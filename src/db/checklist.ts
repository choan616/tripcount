// 여행 준비물 체크리스트 읽기·쓰기 (F-18, D-85). 항목은 여행마다 따로 두고 공유 여행에서는 항목 하나씩 맞춰진다
import type { TripCountDatabase } from './index.ts'
import type { ChecklistItem } from './schema.ts'

/** 목록이 비었을 때 '자주 챙기는 것 넣기'로 한 번에 넣는 항목 */
export const COMMON_ITEMS: readonly string[] = [
  '여권',
  '항공권·숙소 예약 확인',
  '여행자 보험',
  '현지 돈·해외 결제 카드',
  'eSIM·포켓 와이파이',
  '휴대폰 충전기·보조 배터리',
  '멀티 어댑터(돼지코)',
  '상비약',
  '세면도구',
  '갈아입을 옷',
]

/** 순서대로. 안 챙긴 것과 챙긴 것은 화면이 나눈다 */
export function sortChecklist(items: readonly ChecklistItem[]): ChecklistItem[] {
  return [...items].sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
}

export async function listChecklist(db: TripCountDatabase, tripId: string): Promise<ChecklistItem[]> {
  return sortChecklist(await db.getAllFromIndex('checklistItems', 'by-trip', tripId))
}

/** 글을 다듬어 끝에 붙인다. 빈 글은 건너뛴다. 붙인 항목을 돌려준다 */
export async function addChecklistItems(
  db: TripCountDatabase,
  tripId: string,
  texts: readonly string[],
  ctx: { now: string; newId: () => string },
): Promise<ChecklistItem[]> {
  const tx = db.transaction('checklistItems', 'readwrite')
  const existing = await tx.store.index('by-trip').getAll(tripId)
  let order = existing.reduce((max, i) => Math.max(max, i.order), -1)
  const added: ChecklistItem[] = []
  for (const raw of texts) {
    const text = raw.trim()
    if (text === '') continue
    const item: ChecklistItem = { id: ctx.newId(), tripId, text, done: false, order: ++order, createdAt: ctx.now }
    await tx.store.put(item)
    added.push(item)
  }
  await tx.done
  return added
}

/** 체크하거나 푼다. 다른 기기에서 지워졌으면 아무것도 하지 않는다 */
export async function setChecklistDone(db: TripCountDatabase, id: string, done: boolean): Promise<void> {
  const tx = db.transaction('checklistItems', 'readwrite')
  const item = await tx.store.get(id)
  if (item !== undefined && item.done !== done) await tx.store.put({ ...item, done })
  await tx.done
}

export async function deleteChecklistItem(db: TripCountDatabase, id: string): Promise<void> {
  await db.delete('checklistItems', id)
}
