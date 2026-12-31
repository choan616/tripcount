// 여행·일정 저장 — 여러 스토어에 걸치는 쓰기(여행 삭제, 동행자 빼기 검사)만 모은다. 단건 get/put 은 화면이 db 를 직접 쓴다
import type { TripCountDatabase } from './index.ts'
import { tripRange } from './index.ts'
import { listPlaces } from './places.ts'
import type { SavedPlace, ScheduleItem } from './schema.ts'
import { sortScheduleItems } from '../schedule/days.ts'
import { itemToWishPlace, placeAfterDelete } from '../schedule/savedPlace.ts'
import { moveItem, placeItem, retimeMoved } from '../schedule/order.ts'
import { planImport, type ImportEntry, type ImportPlan } from '../schedule/import.ts'
import { shareKey } from '../share/sync.ts'

/** 여행 하나의 일정 전부, 날짜 → 순서 */
export async function listScheduleItems(db: TripCountDatabase, tripId: string): Promise<ScheduleItem[]> {
  return sortScheduleItems(await db.getAllFromIndex('scheduleItems', 'by-trip-date', tripRange(tripId)))
}

/**
 * 여행과 거기 딸린 일정·지출·영수증·준비물·가고 싶은 곳을 한 트랜잭션으로 지운다.
 * 중간에 실패하면 전부 되돌아간다 — 주인 없는 지출이 남으면 결산이 틀어진다.
 * 공유 중인 여행이면 이 기기의 공유 연결만 끊는다. 드라이브 파일과 동행자 기기의 기록은 남는다 (D-49)
 */
export async function deleteTripCascade(db: TripCountDatabase, tripId: string): Promise<void> {
  const tx = db.transaction(['trips', 'scheduleItems', 'expenses', 'receipts', 'checklistItems', 'checklistGroups', 'savedPlaces', 'settings'], 'readwrite')
  const range = tripRange(tripId)
  const expenseKeys = await tx.objectStore('expenses').index('by-trip-spentAt').getAllKeys(range)
  const receipts = tx.objectStore('receipts')
  for (const expenseId of expenseKeys) {
    for (const receiptId of await receipts.index('by-expense').getAllKeys(expenseId)) await receipts.delete(receiptId)
    await tx.objectStore('expenses').delete(expenseId)
  }
  const schedule = tx.objectStore('scheduleItems')
  for (const id of await schedule.index('by-trip-date').getAllKeys(range)) await schedule.delete(id)
  const checklist = tx.objectStore('checklistItems')
  for (const id of await checklist.index('by-trip').getAllKeys(tripId)) await checklist.delete(id)
  const groups = tx.objectStore('checklistGroups')
  for (const id of await groups.index('by-trip').getAllKeys(tripId)) await groups.delete(id)
  const places = tx.objectStore('savedPlaces')
  for (const id of await places.index('by-trip').getAllKeys(tripId)) await places.delete(id)
  await tx.objectStore('trips').delete(tripId)
  await tx.objectStore('settings').delete(shareKey(tripId))
  await tx.done
}

/**
 * 동행자를 빼려 할 때, 지출에 낸 사람·나눌 사람·면세 여권 주인으로 걸려 있는 사람의 id.
 * 걸린 사람을 빼면 정산(F-23)에서 그 몫이 사라지므로 화면이 막는다
 */
export async function travelersInUse(db: TripCountDatabase, tripId: string, travelerIds: readonly string[]): Promise<string[]> {
  if (travelerIds.length === 0) return []
  const wanted = new Set(travelerIds)
  const used = new Set<string>()
  for (const expense of await db.getAllFromIndex('expenses', 'by-trip-spentAt', tripRange(tripId))) {
    for (const id of [expense.paidBy, ...expense.splitAmong, ...(expense.taxFree === undefined ? [] : [expense.taxFree.passport])]) if (wanted.has(id)) used.add(id)
  }
  return travelerIds.filter((id) => used.has(id))
}

/**
 * 지운 일정을 같은 id·내용으로 되돌리고, 그때 미배정으로 돌린 지출 중 아직 남아 있고 미배정인 것만 다시 붙인다 (D-119).
 * 그사이 공유 맞추기로 지운 표시가 올라갔어도 같은 id 로 다시 생겨 새 꼬리표가 붙으므로 동행자 폰에도 되살아난다 (D-47)
 */
export async function restoreScheduleItem(db: TripCountDatabase, item: ScheduleItem, expenseIds: readonly string[]): Promise<void> {
  const tx = db.transaction(['scheduleItems', 'expenses'], 'readwrite')
  await tx.objectStore('scheduleItems').put(item)
  const expenses = tx.objectStore('expenses')
  for (const id of expenseIds) {
    const expense = await expenses.get(id)
    if (expense !== undefined && expense.scheduleItemId === undefined) await expenses.put({ ...expense, scheduleItemId: item.id })
  }
  await tx.done
}

/**
 * 찜한 장소 '일정 −'(D-142). 일정을 지우고(붙은 지출은 미배정으로) wish 를 주면 같은 트랜잭션으로 가고 싶은 곳 끝에 더한다 —
 * 찜한 장소와 이어지지 않은 일정을 빼면 그 장소가 가고 싶은 곳으로 간다. 미배정으로 돌린 지출 id 를 돌려준다(undoUnschedule 이 쓴다)
 */
export async function unscheduleItem(db: TripCountDatabase, item: Pick<ScheduleItem, 'id'>, wish?: SavedPlace): Promise<string[]> {
  const tx = db.transaction(['scheduleItems', 'expenses', 'savedPlaces'], 'readwrite')
  const expenses = tx.objectStore('expenses')
  const detached: string[] = []
  for (const expense of await expenses.index('by-schedule').getAll(item.id)) {
    const { scheduleItemId: _drop, ...rest } = expense
    await expenses.put(rest)
    detached.push(expense.id)
  }
  await tx.objectStore('scheduleItems').delete(item.id)
  if (wish !== undefined) {
    const places = tx.objectStore('savedPlaces')
    const all = await places.index('by-trip').getAll(wish.tripId)
    await places.put({ ...wish, order: all.reduce((max, p) => Math.max(max, p.order), -1) + 1 })
  }
  await tx.done
  return detached
}

/** deleteScheduleItem 이 한 일. undoUnschedule 에 detached·wishId 를 그대로 넘기면 되돌아간다 */
export interface DeletedSchedule {
  /** 미배정으로 돌린 지출 id */
  detached: string[]
  /** 가고 싶은 곳에 새로 더한 장소 id */
  wishId: string | undefined
  /** 그 장소가 가고 싶은 곳으로 갔는지(새로 더했거나 원래 찜한 장소가 돌아왔거나) */
  moved: boolean
}

/**
 * 일정 탭·일정 편집에서 일정 하나를 지운다. 붙어 있던 지출은 지우지 않고 미배정으로 돌리고(F-04),
 * 장소는 사라지지 않게 가고 싶은 곳에 남긴다(D-152, 옮길지는 placeAfterDelete). base 는 새로 더할 장소의 id·만든 시각
 */
export async function deleteScheduleItem(db: TripCountDatabase, item: ScheduleItem, base: Pick<SavedPlace, 'id' | 'createdAt'>): Promise<DeletedSchedule> {
  const after = placeAfterDelete(item, await listScheduleItems(db, item.tripId), await listPlaces(db, item.tripId))
  const wish = after === 'new' ? itemToWishPlace(item, { ...base, tripId: item.tripId }) : undefined
  return { detached: await unscheduleItem(db, item, wish), wishId: wish?.id, moved: after !== 'none' }
}

/** '일정 −'·일정 지우기(D-152) 되돌리기 — 일정과 지출을 restoreScheduleItem 처럼 되살리고, 그때 가고 싶은 곳에 더한 장소(wishId)를 지운다 (D-142) */
export async function undoUnschedule(db: TripCountDatabase, item: ScheduleItem, expenseIds: readonly string[], wishId?: string): Promise<void> {
  await restoreScheduleItem(db, item, expenseIds)
  if (wishId !== undefined) await db.delete('savedPlaces', wishId)
}

/** 하루 일정 중 order·시간이 바뀐 것만 쓴다. 공유 여행에서는 쓴 일정마다 고친 시각이 붙어 동행자 폰에 맞춰진다 (D-47) */
async function putChanged(
  store: { put(item: ScheduleItem): Promise<unknown> },
  before: readonly ScheduleItem[],
  after: readonly ScheduleItem[],
  always?: string,
): Promise<void> {
  const prev = new Map(before.map((i) => [i.id, i] as const))
  for (const item of after) {
    const old = prev.get(item.id)
    if (item.id === always || old?.order !== item.order || old.startTime !== item.startTime || old.endTime !== item.endTime) await store.put(item)
  }
}

/**
 * 일정을 저장한다(S4). 날짜·시작 시간이 그대로거나 시작 시간만 지웠으면 순서도 그대로 두고, 새 일정이거나 둘 중 하나가 바뀌면
 * 그날 시간 순서에 맞는 자리(시간이 없으면 끝)에 넣고 그날 order 를 다시 매긴다. 한 트랜잭션이다 (D-55).
 * 찜한 장소에서 넣은 일정은 item.savedPlaceId 로 그 장소와 이어지고 장소는 지우지 않는다 — 찜한 장소 화면이 '일정에 넣은 곳'으로 보인다 (D-142, D-133 의 지우기를 바꿈).
 * newPlace 를 주면 찜한 장소 끝에 같은 트랜잭션으로 더한다 — 일정을 저장하며 '자주 가는 곳으로 찜하기'를 체크했을 때 (D-138)
 */
export async function saveScheduleItem(db: TripCountDatabase, item: ScheduleItem, existing: ScheduleItem | null, newPlace?: SavedPlace): Promise<void> {
  const tx = db.transaction(['scheduleItems', 'savedPlaces'], 'readwrite')
  const store = tx.objectStore('scheduleItems')
  // 시간만 지운 일정(D-89)도 자리를 지킨다 — 시간이 없어졌다고 그날 끝으로 보내지 않는다
  if (existing !== null && existing.date === item.date && (existing.startTime === item.startTime || item.startTime === undefined)) {
    await store.put({ ...item, order: existing.order })
  } else {
    const day = sortScheduleItems(await store.index('by-trip-date').getAll([item.tripId, item.date])).filter((i) => i.id !== item.id)
    await putChanged(store, day, placeItem(day, item), item.id)
  }
  if (newPlace !== undefined) {
    const places = tx.objectStore('savedPlaces')
    const all = await places.index('by-trip').getAll(newPlace.tripId)
    await places.put({ ...newPlace, order: all.reduce((max, p) => Math.max(max, p.order), -1) + 1 })
  }
  await tx.done
}

/**
 * S3 끌어 놓기. 그날 일정을 다시 읽어 fromId 를 빼고 남은 일정 사이 slot 번째 자리에 넣고, 시작 시간을 새 순서에 맞춘 뒤(D-97)
 * 그날 order·시간을 한 트랜잭션에 쓴다. 날짜는 바꾸지 않는다(다른 날로 옮기기는 S4 에서)
 */
export async function moveScheduleItem(db: TripCountDatabase, tripId: string, fromId: string, slot: number): Promise<void> {
  const tx = db.transaction('scheduleItems', 'readwrite')
  const from = await tx.store.get(fromId)
  if (from !== undefined && from.tripId === tripId) {
    const day = sortScheduleItems(await tx.store.index('by-trip-date').getAll([tripId, from.date]))
    const moved = moveItem(day, fromId, slot)
    if (moved !== null) await putChanged(tx.store, day, retimeMoved(day, moved, fromId))
  }
  await tx.done
}

/**
 * S3 손잡이로 끌어 날짜 칩에 놓기(D-121). 일정을 다시 읽어 그날로 옮기고, 그날 일정 사이 시간 순서 자리(시간이 없으면 끝)에 넣는다 —
 * 편집 화면에서 날짜를 바꿀 때(D-55)와 같은 자리다. 시간은 그대로 둔다. 옮기기 전 일정을 돌려준다(되돌리기가 쓴다).
 * 이미 그날이거나 없거나 이 여행 일정이 아니면 아무것도 쓰지 않고 null
 */
export async function moveScheduleItemToDate(db: TripCountDatabase, tripId: string, id: string, date: string): Promise<ScheduleItem | null> {
  const tx = db.transaction('scheduleItems', 'readwrite')
  const from = await tx.store.get(id)
  let before: ScheduleItem | null = null
  if (from !== undefined && from.tripId === tripId && from.date !== date) {
    const day = sortScheduleItems(await tx.store.index('by-trip-date').getAll([tripId, date]))
    await putChanged(tx.store, day, placeItem(day, { ...from, date }), id)
    before = from
  }
  await tx.done
  return before
}

/**
 * 날짜 옮기기 되돌리기 — 지금 기록을 다시 읽어 날짜·order·시작·끝 시간만 옮기기 전 값으로 돌린다(그 사이 고친 이름·메모는 그대로).
 * 그 사이 지워진 일정은 건너뛴다
 */
export async function restoreScheduleSlots(db: TripCountDatabase, before: readonly ScheduleItem[]): Promise<void> {
  const tx = db.transaction('scheduleItems', 'readwrite')
  for (const old of before) {
    const now = await tx.store.get(old.id)
    if (now === undefined) continue
    const { startTime: _s, endTime: _e, ...rest } = now
    await tx.store.put({
      ...rest,
      date: old.date,
      order: old.order,
      ...(old.startTime !== undefined && { startTime: old.startTime }),
      ...(old.endTime !== undefined && { endTime: old.endTime }),
    })
  }
  await tx.done
}

/**
 * 일정 가져오기(D-90) — 한 트랜잭션 안에서 이 여행 일정을 다시 읽고 계획을 새로 세워 바뀐 것만 쓴다.
 * 미리보기 뒤에 동행자 쪽 맞추기가 끼어들어도 그 사이 바뀐 일정 기준으로 더하거나 고친다. 지우는 일정은 없다
 */
export async function importScheduleItems(db: TripCountDatabase, tripId: string, entries: readonly ImportEntry[], newId: () => string): Promise<ImportPlan> {
  const tx = db.transaction('scheduleItems', 'readwrite')
  const existing = await tx.store.index('by-trip-date').getAll(tripRange(tripId))
  const plan = planImport(existing, entries, tripId, newId)
  for (const item of plan.writes) await tx.store.put(item)
  await tx.done
  return plan
}
