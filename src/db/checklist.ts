// 여행 준비물 체크리스트와 그룹 읽기·쓰기 (F-18, D-85). 공유 여행에서는 항목·그룹이 하나씩 맞춰지고, '나만' 항목은 이 기기에만 둔다 (D-107)
import type { TripCountDatabase } from './index.ts'
import type { ChecklistGroup, ChecklistItem } from './schema.ts'

/** 목록이 비었을 때 '자주 챙기는 것 넣기'로 한 번에 넣는 그룹과 항목 */
export const COMMON_GROUPS: readonly { name: string; items: readonly string[] }[] = [
  { name: '서류', items: ['여권', '항공권·숙소 예약 확인', '여행자 보험'] },
  { name: '돈·통신', items: ['현지 돈·해외 결제 카드', 'eSIM·포켓 와이파이'] },
  { name: '전자기기', items: ['휴대폰 충전기·보조 배터리', '멀티 어댑터(돼지코)'] },
  { name: '생활', items: ['상비약', '세면도구', '갈아입을 옷'] },
]

export const COMMON_ITEM_COUNT = COMMON_GROUPS.reduce((n, g) => n + g.items.length, 0)

interface Ordered {
  id: string
  order: number
  createdAt: string
}

/** 순서대로. 안 챙긴 것과 챙긴 것, 그룹 나누기는 화면이 한다 */
export function sortChecklist<T extends Ordered>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
}

export async function listChecklist(db: TripCountDatabase, tripId: string): Promise<ChecklistItem[]> {
  return sortChecklist(await db.getAllFromIndex('checklistItems', 'by-trip', tripId))
}

export async function loadChecklist(db: TripCountDatabase, tripId: string): Promise<{ groups: ChecklistGroup[]; items: ChecklistItem[] }> {
  const tx = db.transaction(['checklistGroups', 'checklistItems'], 'readonly')
  const [groups, items] = await Promise.all([
    tx.objectStore('checklistGroups').index('by-trip').getAll(tripId),
    tx.objectStore('checklistItems').index('by-trip').getAll(tripId),
  ])
  await tx.done
  return { groups: sortChecklist(groups), items: sortChecklist(items) }
}

/** 글을 다듬어 끝에 붙인다. 빈 글은 건너뛴다. 그룹이 없으면 '기타'다. mine 이면 '나만' 항목이다. 붙인 항목을 돌려준다 */
export async function addChecklistItems(
  db: TripCountDatabase,
  tripId: string,
  texts: readonly string[],
  ctx: { now: string; newId: () => string },
  groupId?: string,
  mine = false,
): Promise<ChecklistItem[]> {
  const tx = db.transaction('checklistItems', 'readwrite')
  const existing = await tx.store.index('by-trip').getAll(tripId)
  let order = existing.reduce((max, i) => Math.max(max, i.order), -1)
  const added: ChecklistItem[] = []
  for (const raw of texts) {
    const text = raw.trim()
    if (text === '') continue
    const item: ChecklistItem = { id: ctx.newId(), tripId, text, done: false, order: ++order, createdAt: ctx.now }
    if (groupId !== undefined) item.groupId = groupId
    if (mine) item.mine = true
    await tx.store.put(item)
    added.push(item)
  }
  await tx.done
  return added
}

/** 그룹을 끝에 만든다. 이름이 비었으면 만들지 않고 null */
export async function addChecklistGroup(
  db: TripCountDatabase,
  tripId: string,
  name: string,
  ctx: { now: string; newId: () => string },
): Promise<ChecklistGroup | null> {
  const trimmed = name.trim()
  if (trimmed === '') return null
  const tx = db.transaction('checklistGroups', 'readwrite')
  const existing = await tx.store.index('by-trip').getAll(tripId)
  const order = existing.reduce((max, g) => Math.max(max, g.order), -1) + 1
  const group: ChecklistGroup = { id: ctx.newId(), tripId, name: trimmed, order, createdAt: ctx.now }
  await tx.store.put(group)
  await tx.done
  return group
}

/** 그룹 이름을 바꾼다. 빈 이름이나 다른 기기에서 지워진 그룹은 그대로 둔다 */
export async function renameChecklistGroup(db: TripCountDatabase, id: string, name: string): Promise<void> {
  const trimmed = name.trim()
  if (trimmed === '') return
  const tx = db.transaction('checklistGroups', 'readwrite')
  const group = await tx.store.get(id)
  if (group !== undefined && group.name !== trimmed) await tx.store.put({ ...group, name: trimmed })
  await tx.done
}

/** 그룹을 지우고 그 안 항목은 '기타'로 옮긴다(항목은 지우지 않는다). 옮긴 항목 수를 돌려준다 */
export async function deleteChecklistGroup(db: TripCountDatabase, id: string): Promise<number> {
  const tx = db.transaction(['checklistGroups', 'checklistItems'], 'readwrite')
  const group = await tx.objectStore('checklistGroups').get(id)
  let moved = 0
  if (group !== undefined) {
    const items = tx.objectStore('checklistItems')
    for (const item of await items.index('by-trip').getAll(group.tripId)) {
      if (item.groupId !== id) continue
      const { groupId: _drop, ...rest } = item
      await items.put(rest)
      moved++
    }
    await tx.objectStore('checklistGroups').delete(id)
  }
  await tx.done
  return moved
}

/** 자주 챙기는 그룹과 항목을 한 번에 넣는다 */
export async function addCommonChecklist(
  db: TripCountDatabase,
  tripId: string,
  ctx: { now: string; newId: () => string },
): Promise<{ groups: ChecklistGroup[]; items: ChecklistItem[] }> {
  const groups: ChecklistGroup[] = []
  const items: ChecklistItem[] = []
  for (const common of COMMON_GROUPS) {
    const group = await addChecklistGroup(db, tripId, common.name, ctx)
    if (group === null) continue
    groups.push(group)
    items.push(...(await addChecklistItems(db, tripId, common.items, ctx, group.id)))
  }
  return { groups, items }
}

/** 체크하거나 푼다. 다른 기기에서 지워졌으면 아무것도 하지 않는다 */
export async function setChecklistDone(db: TripCountDatabase, id: string, done: boolean): Promise<void> {
  const tx = db.transaction('checklistItems', 'readwrite')
  const item = await tx.store.get(id)
  if (item !== undefined && item.done !== done) await tx.store.put({ ...item, done })
  await tx.done
}

/** 항목을 다른 그룹으로 옮긴다. groupId가 없으면 '기타'로. 다른 기기에서 지워졌으면 아무것도 하지 않는다 */
export async function moveChecklistItem(db: TripCountDatabase, id: string, groupId: string | undefined): Promise<void> {
  const tx = db.transaction('checklistItems', 'readwrite')
  const item = await tx.store.get(id)
  if (item !== undefined && item.groupId !== groupId) {
    const { groupId: _drop, ...rest } = item
    await tx.store.put(groupId === undefined ? rest : { ...rest, groupId })
  }
  await tx.done
}

/**
 * '나만'(이 기기에만)과 '함께'(공유)를 바꾼다. 다른 기기에서 지워졌으면 아무것도 하지 않는다.
 * 함께 → 나만이면 동행자 폰의 항목은 그대로 남고 이 폰에서만 따로 챙긴다. 나만 → 함께면 다음 맞추기에서 동행자 폰에 들어간다
 */
export async function setChecklistMine(db: TripCountDatabase, id: string, mine: boolean): Promise<void> {
  const tx = db.transaction('checklistItems', 'readwrite')
  const item = await tx.store.get(id)
  if (item !== undefined && (item.mine === true) !== mine) {
    const { mine: _drop, ...rest } = item
    await tx.store.put(mine ? { ...rest, mine: true } : rest)
  }
  await tx.done
}

export async function deleteChecklistItem(db: TripCountDatabase, id: string): Promise<void> {
  await db.delete('checklistItems', id)
}
