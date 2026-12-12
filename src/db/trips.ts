// 여행·일정 저장 — 여러 스토어에 걸치는 쓰기(여행 삭제, 동행자 빼기 검사)만 모은다. 단건 get/put 은 화면이 db 를 직접 쓴다
import type { TripCountDatabase } from './index.ts'
import { tripRange } from './index.ts'
import type { ScheduleItem } from './schema.ts'
import { sortScheduleItems } from '../schedule/days.ts'
import { shareKey } from '../share/sync.ts'

/** 여행 하나의 일정 전부, 시간순 */
export async function listScheduleItems(db: TripCountDatabase, tripId: string): Promise<ScheduleItem[]> {
  return sortScheduleItems(await db.getAllFromIndex('scheduleItems', 'by-trip-date', tripRange(tripId)))
}

/**
 * 여행과 거기 딸린 일정·지출·영수증을 한 트랜잭션으로 지운다.
 * 중간에 실패하면 전부 되돌아간다 — 주인 없는 지출이 남으면 결산이 틀어진다.
 * 공유 중인 여행이면 이 기기의 공유 연결만 끊는다. 드라이브 파일과 동행자 기기의 기록은 남는다 (D-49)
 */
export async function deleteTripCascade(db: TripCountDatabase, tripId: string): Promise<void> {
  const tx = db.transaction(['trips', 'scheduleItems', 'expenses', 'receipts', 'settings'], 'readwrite')
  const range = tripRange(tripId)
  const expenseKeys = await tx.objectStore('expenses').index('by-trip-spentAt').getAllKeys(range)
  const receipts = tx.objectStore('receipts')
  for (const expenseId of expenseKeys) {
    for (const receiptId of await receipts.index('by-expense').getAllKeys(expenseId)) await receipts.delete(receiptId)
    await tx.objectStore('expenses').delete(expenseId)
  }
  const schedule = tx.objectStore('scheduleItems')
  for (const id of await schedule.index('by-trip-date').getAllKeys(range)) await schedule.delete(id)
  await tx.objectStore('trips').delete(tripId)
  await tx.objectStore('settings').delete(shareKey(tripId))
  await tx.done
}

/**
 * 동행자를 빼려 할 때, 지출에 낸 사람·나눌 사람으로 걸려 있는 사람의 id.
 * 걸린 사람을 빼면 정산(F-23)에서 그 몫이 사라지므로 화면이 막는다
 */
export async function travelersInUse(db: TripCountDatabase, tripId: string, travelerIds: readonly string[]): Promise<string[]> {
  if (travelerIds.length === 0) return []
  const wanted = new Set(travelerIds)
  const used = new Set<string>()
  for (const expense of await db.getAllFromIndex('expenses', 'by-trip-spentAt', tripRange(tripId))) {
    for (const id of [expense.paidBy, ...expense.splitAmong]) if (wanted.has(id)) used.add(id)
  }
  return travelerIds.filter((id) => used.has(id))
}

/** 일정 하나를 지운다. 거기 붙어 있던 지출은 지우지 않고 미배정으로 돌린다 (F-04) */
export async function deleteScheduleItem(db: TripCountDatabase, item: Pick<ScheduleItem, 'id'>): Promise<void> {
  const tx = db.transaction(['scheduleItems', 'expenses'], 'readwrite')
  const expenses = tx.objectStore('expenses')
  for (const expense of await expenses.index('by-schedule').getAll(item.id)) {
    const { scheduleItemId: _drop, ...rest } = expense
    await expenses.put(rest)
  }
  await tx.objectStore('scheduleItems').delete(item.id)
  await tx.done
}
