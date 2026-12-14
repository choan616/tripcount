// 준비물 체크리스트 저장 동작 고정 — 끝에 붙이기, 빈 글 건너뛰기, 체크, 지우기, 여행 삭제 연쇄 (F-18, D-85)
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addChecklistItems, COMMON_ITEMS, deleteChecklistItem, listChecklist, setChecklistDone, sortChecklist } from './checklist.ts'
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

  it('자주 챙기는 것을 한 번에 넣는다', async () => {
    await addChecklistItems(db, 't1', COMMON_ITEMS, ctx)
    expect((await listChecklist(db, 't1')).map((i) => i.text)).toEqual([...COMMON_ITEMS])
  })

  it('여행을 지우면 그 여행 준비물만 지워진다', async () => {
    await db.put('trips', { id: 't1', name: 't1', countries: [], baseCurrency: 'JPY', homeCurrency: 'KRW', travelers: [], createdAt: '2026-12-14T13:00' })
    await addChecklistItems(db, 't1', ['여권'], ctx)
    await addChecklistItems(db, 't2', ['우산'], ctx)
    await deleteTripCascade(db, 't1')
    expect(await listChecklist(db, 't1')).toEqual([])
    expect(await listChecklist(db, 't2')).toHaveLength(1)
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
