// 준비물 체크리스트 저장 동작 고정 — 끝에 붙이기, 빈 글 건너뛰기, 체크, 지우기, 그룹, 그룹 옮기기, 여행 삭제 연쇄 (F-18, D-85)
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  addChecklistGroup,
  addChecklistItems,
  addCommonChecklist,
  COMMON_GROUPS,
  COMMON_ITEM_COUNT,
  deleteChecklistGroup,
  deleteChecklistItem,
  listChecklist,
  loadChecklist,
  moveChecklistItem,
  renameChecklistGroup,
  setChecklistDone,
  setChecklistMine,
  sortChecklist,
} from './checklist.ts'
import { closeTripCountDB, DB_NAME, openTripCountDB, type TripCountDatabase } from './index.ts'
import type { ChecklistItem } from './schema.ts'
import { deleteTripCascade } from './trips.ts'

let db: TripCountDatabase
let seq = 0
const ctx = { now: '2026-12-14T13:00', newId: () => `c${++seq}` }

beforeEach(async () => {
  seq = 0
  db = await openTripCountDB()
})

afterEach(async () => {
  await closeTripCountDB()
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(new Error('DB 삭제 실패'))
  })
})

describe('준비물 체크리스트', () => {
  it('글을 다듬어 끝에 붙이고 빈 글은 건너뛴다', async () => {
    await addChecklistItems(db, 't1', ['  여권 ', ''], ctx)
    const added = await addChecklistItems(db, 't1', ['충전기', '   '], ctx)
    expect(added.map((i) => i.text)).toEqual(['충전기'])
    const list = await listChecklist(db, 't1')
    expect(list.map((i) => [i.text, i.order, i.done])).toEqual([
      ['여권', 0, false],
      ['충전기', 1, false],
    ])
  })

  it('지운 뒤 넣어도 남은 것 뒤에 붙는다', async () => {
    await addChecklistItems(db, 't1', ['a', 'b', 'c'], ctx)
    await deleteChecklistItem(db, 'c3')
    await addChecklistItems(db, 't1', ['d'], ctx)
    expect((await listChecklist(db, 't1')).map((i) => i.text)).toEqual(['a', 'b', 'd'])
  })

  it('여행마다 따로 둔다', async () => {
    await addChecklistItems(db, 't1', ['여권'], ctx)
    await addChecklistItems(db, 't2', ['우산'], ctx)
    expect((await listChecklist(db, 't2')).map((i) => i.text)).toEqual(['우산'])
  })

  it('체크하고 풀 수 있고, 없는 항목은 그냥 넘어간다', async () => {
    await addChecklistItems(db, 't1', ['여권'], ctx)
    await setChecklistDone(db, 'c1', true)
    expect((await db.get('checklistItems', 'c1'))?.done).toBe(true)
    await setChecklistDone(db, 'c1', false)
    expect((await db.get('checklistItems', 'c1'))?.done).toBe(false)
    await setChecklistDone(db, 'nope', true)
    expect(await db.get('checklistItems', 'nope')).toBeUndefined()
  })

  it("'나만' 항목으로 넣고, 함께·나만을 바꿀 수 있다. 없는 항목은 그냥 넘어간다 (D-107)", async () => {
    await addChecklistItems(db, 't1', ['양말'], ctx, undefined, true)
    await addChecklistItems(db, 't1', ['어댑터'], ctx)
    expect((await db.get('checklistItems', 'c1'))?.mine).toBe(true)
    expect(await db.get('checklistItems', 'c2')).not.toHaveProperty('mine')
    await setChecklistMine(db, 'c1', false)
    expect(await db.get('checklistItems', 'c1')).not.toHaveProperty('mine')
    await setChecklistMine(db, 'c2', true)
    expect((await db.get('checklistItems', 'c2'))?.mine).toBe(true)
    await setChecklistMine(db, 'nope', true)
    expect(await db.get('checklistItems', 'nope')).toBeUndefined()
  })

  it('자주 챙기는 것을 그룹째 한 번에 넣는다', async () => {
    await addCommonChecklist(db, 't1', ctx)
    const { groups, items } = await loadChecklist(db, 't1')
    expect(groups.map((g) => g.name)).toEqual(COMMON_GROUPS.map((g) => g.name))
    expect(items).toHaveLength(COMMON_ITEM_COUNT)
    expect(COMMON_ITEM_COUNT).toBe(10)
    const docs = groups.find((g) => g.name === '서류')
    expect(items.filter((i) => i.groupId === docs?.id).map((i) => i.text)).toEqual(['여권', '항공권·숙소 예약 확인', '여행자 보험'])
  })

  it('그룹을 만들고 이름을 바꾼다. 빈 이름은 무시한다', async () => {
    expect(await addChecklistGroup(db, 't1', '   ', ctx)).toBeNull()
    const a = await addChecklistGroup(db, 't1', ' 서류 ', ctx)
    const b = await addChecklistGroup(db, 't1', '아이 짐', ctx)
    expect([a?.name, a?.order, b?.order]).toEqual(['서류', 0, 1])
    await renameChecklistGroup(db, b!.id, ' 아이 ')
    await renameChecklistGroup(db, a!.id, '  ')
    await renameChecklistGroup(db, 'nope', '없음')
    expect((await loadChecklist(db, 't1')).groups.map((g) => g.name)).toEqual(['서류', '아이'])
  })

  it('그룹에 넣은 항목은 그 그룹을 갖고, 그룹을 지우면 항목은 남아 기타로 간다', async () => {
    const g = await addChecklistGroup(db, 't1', '서류', ctx)
    await addChecklistItems(db, 't1', ['여권', '비자'], ctx, g!.id)
    await addChecklistItems(db, 't1', ['우산'], ctx)
    expect(await deleteChecklistGroup(db, g!.id)).toBe(2)
    const { groups, items } = await loadChecklist(db, 't1')
    expect(groups).toEqual([])
    expect(items.map((i) => [i.text, 'groupId' in i])).toEqual([
      ['여권', false],
      ['비자', false],
      ['우산', false],
    ])
    expect(await deleteChecklistGroup(db, 'nope')).toBe(0)
  })

  it('항목을 다른 그룹이나 기타로 옮기고, 없는 항목은 그냥 넘어간다', async () => {
    const g1 = await addChecklistGroup(db, 't1', '서류', ctx)
    const g2 = await addChecklistGroup(db, 't1', '생활', ctx)
    const [passport] = await addChecklistItems(db, 't1', ['여권'], ctx, g1!.id)
    await moveChecklistItem(db, passport!.id, g2!.id)
    expect((await listChecklist(db, 't1'))[0]?.groupId).toBe(g2!.id)
    await moveChecklistItem(db, passport!.id, undefined)
    const moved = (await listChecklist(db, 't1'))[0]
    expect(moved !== undefined && 'groupId' in moved).toBe(false)
    expect(moved?.text).toBe('여권')
    await moveChecklistItem(db, 'nope', g1!.id)
    expect(await listChecklist(db, 't1')).toHaveLength(1)
  })

  it('여행을 지우면 그 여행 준비물만 지워진다', async () => {
    await db.put('trips', { id: 't1', name: 't1', countries: [], baseCurrency: 'JPY', homeCurrency: 'KRW', travelers: [], createdAt: '2026-12-14T13:00' })
    await addChecklistItems(db, 't1', ['여권'], ctx)
    await addChecklistGroup(db, 't1', '서류', ctx)
    await addChecklistItems(db, 't2', ['우산'], ctx)
    await addChecklistGroup(db, 't2', '생활', ctx)
    await deleteTripCascade(db, 't1')
    expect(await loadChecklist(db, 't1')).toEqual({ groups: [], items: [] })
    const t2 = await loadChecklist(db, 't2')
    expect([t2.groups.length, t2.items.length]).toEqual([1, 1])
  })

  it('같은 순서면 먼저 만든 것이 앞', () => {
    const base = { tripId: 't1', done: false, order: 0 }
    const items: ChecklistItem[] = [
      { ...base, id: 'b', text: 'b', createdAt: '2026-12-14T13:01' },
      { ...base, id: 'a', text: 'a', createdAt: '2026-12-14T13:00' },
    ]
    expect(sortChecklist(items).map((i) => i.id)).toEqual(['a', 'b'])
  })
})
