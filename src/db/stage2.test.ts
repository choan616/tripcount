// 여행 삭제 연쇄·일정 삭제·분류 관리 저장 동작 고정 — fake-indexeddb 위에서 실제 트랜잭션으로 확인한다
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeTripCountDB, DB_NAME, openTripCountDB, type TripCountDatabase } from './index.ts'
import type { Expense, Receipt, ScheduleItem, Trip } from './schema.ts'
import { deleteScheduleItem, deleteTripCascade, restoreScheduleItem, importScheduleItems, listScheduleItems, saveScheduleItem, travelersInUse } from './trips.ts'
import {
  addCategory,
  CategoryInUseError,
  DEFAULT_CATEGORIES,
  deleteCategory,
  listCategories,
  moveCategory,
  updateCategory,
} from './categories.ts'

function trip(id: string): Trip {
  return {
    id,
    name: id,
    startDate: '2026-12-18',
    endDate: '2026-12-21',
    countries: ['JP'],
    baseCurrency: 'JPY',
    homeCurrency: 'KRW',
    travelers: [{ id: 'p1', name: '나' }, { id: 'p2', name: '동행' }],
    createdAt: '2026-12-11T10:00',
  }
}

function item(id: string, tripId: string, date: string, startTime?: string): ScheduleItem {
  return { id, tripId, date, title: id, order: 0, ...(startTime !== undefined && { startTime }) }
}

function expense(id: string, tripId: string, extra: Partial<Expense> = {}): Expense {
  return {
    id,
    tripId,
    amount: 1000,
    currency: 'JPY',
    paidBy: 'p1',
    splitAmong: ['p1'],
    categoryId: 'food',
    paymentMethod: 'card',
    phase: 'trip',
    spentAt: '2026-12-18T12:00',
    source: 'manual',
    createdAt: '2026-12-18T12:00',
    ...extra,
  }
}

function receipt(id: string, expenseId: string): Receipt {
  return { id, expenseId, image: new Blob(['x']), ocrText: '', ocrConfidence: 0, parsedFields: {}, createdAt: '2026-12-18T12:00' }
}

function rawDelete(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(new Error('DB 삭제 실패'))
  })
}

let db: TripCountDatabase

beforeEach(async () => {
  db = await openTripCountDB()
})

afterEach(async () => {
  await closeTripCountDB()
  await rawDelete()
})

describe('여행·일정', () => {
  it('여행을 지우면 그 여행의 일정·지출·영수증만 지워진다', async () => {
    await db.put('trips', trip('t1'))
    await db.put('trips', trip('t2'))
    await db.put('scheduleItems', item('s1', 't1', '2026-12-18'))
    await db.put('scheduleItems', item('s2', 't2', '2026-12-18'))
    await db.put('expenses', expense('e1', 't1'))
    await db.put('expenses', expense('e2', 't2'))
    await db.put('receipts', receipt('r1', 'e1'))
    await db.put('receipts', receipt('r2', 'e2'))

    await deleteTripCascade(db, 't1')

    expect(await db.getAllKeys('trips')).toEqual(['t2'])
    expect(await db.getAllKeys('scheduleItems')).toEqual(['s2'])
    expect(await db.getAllKeys('expenses')).toEqual(['e2'])
    expect(await db.getAllKeys('receipts')).toEqual(['r2'])
  })

  it('여행 하나의 일정을 시간순으로 읽는다', async () => {
    await db.put('scheduleItems', item('late', 't1', '2026-12-18', '18:00'))
    await db.put('scheduleItems', item('next', 't1', '2026-12-19', '08:00'))
    await db.put('scheduleItems', item('early', 't1', '2026-12-18', '09:00'))
    await db.put('scheduleItems', item('other', 't2', '2026-12-18', '07:00'))
    expect((await listScheduleItems(db, 't1')).map((i) => i.id)).toEqual(['early', 'late', 'next'])
  })

  it('일정을 지우면 붙어 있던 지출은 남고 미배정이 된다', async () => {
    await db.put('scheduleItems', item('s1', 't1', '2026-12-18'))
    await db.put('expenses', expense('e1', 't1', { scheduleItemId: 's1' }))
    await deleteScheduleItem(db, item('s1', 't1', '2026-12-18'), { id: 'wish', createdAt: '2026-12-26T20:00' })
    expect(await db.get('scheduleItems', 's1')).toBeUndefined()
    const e1 = await db.get('expenses', 'e1')
    expect(e1).toBeDefined()
    expect('scheduleItemId' in e1!).toBe(false)
    expect(await db.getAllFromIndex('expenses', 'by-schedule', 's1')).toEqual([])
  })

  it('되돌리면 같은 일정과 그때 미배정이 된 지출이 다시 붙는다. 그사이 다른 일정에 붙인 지출은 그대로 둔다 (D-119)', async () => {
    const s1 = item('s1', 't1', '2026-12-18', '10:00')
    await db.put('scheduleItems', s1)
    await db.put('scheduleItems', item('s2', 't1', '2026-12-18', '12:00'))
    await db.put('expenses', expense('e1', 't1', { scheduleItemId: 's1' }))
    await db.put('expenses', expense('e2', 't1', { scheduleItemId: 's1' }))
    await db.put('expenses', expense('e3', 't1'))
    const { detached } = await deleteScheduleItem(db, s1, { id: 'wish', createdAt: '2026-12-26T20:00' })
    expect(detached.sort()).toEqual(['e1', 'e2'])
    await db.put('expenses', { ...(await db.get('expenses', 'e2'))!, scheduleItemId: 's2' })
    await db.delete('expenses', 'e1')
    await restoreScheduleItem(db, s1, [...detached, 'e3'])
    expect(await db.get('scheduleItems', 's1')).toEqual(s1)
    expect(await db.get('expenses', 'e1')).toBeUndefined()
    expect((await db.get('expenses', 'e2'))?.scheduleItemId).toBe('s2')
    expect((await db.get('expenses', 'e3'))?.scheduleItemId).toBe('s1')
  })

  it('시간만 지운 일정은 그날 자리를 지키고 시간 키가 빠진다 (D-89)', async () => {
    const a = { ...item('a', 't1', '2026-12-18', '09:00'), order: 0 }
    const b = { ...item('b', 't1', '2026-12-18', '12:00'), order: 1, endTime: '13:00' }
    const c = { ...item('c', 't1', '2026-12-18', '18:00'), order: 2 }
    for (const i of [a, b, c]) await db.put('scheduleItems', i)
    await saveScheduleItem(db, { id: 'b', tripId: 't1', date: '2026-12-18', title: 'b', order: 1 }, b)
    const day = await listScheduleItems(db, 't1')
    expect(day.map((i) => i.id)).toEqual(['a', 'b', 'c'])
    expect(day[1]).toEqual({ id: 'b', tripId: 't1', date: '2026-12-18', title: 'b', order: 1 })
  })

  it('일정 가져오기는 이 여행 일정만 고치고 더하며 지우지 않는다 (D-90)', async () => {
    await db.put('scheduleItems', { ...item('a', 't1', '2026-12-18', '09:00'), order: 0 })
    await db.put('scheduleItems', { ...item('z', 't1', '2026-12-19'), order: 0 })
    await db.put('scheduleItems', { ...item('o', 't2', '2026-12-18'), order: 0 })
    const plan = await importScheduleItems(db, 't1', [{ date: '2026-12-18', title: '새' }, { id: 'a', date: '2026-12-18', title: 'a', startTime: '10:00' }], () => 'n1')
    expect([plan.adds, plan.updates]).toEqual([1, 1])
    const all = await listScheduleItems(db, 't1')
    expect(all.map((i) => [i.id, i.order, i.startTime])).toEqual([['n1', 0, undefined], ['a', 1, '10:00'], ['z', 0, undefined]])
    expect((await listScheduleItems(db, 't2')).map((i) => i.id)).toEqual(['o'])
  })

  it('지출에 걸린 동행자를 찾는다', async () => {
    await db.put('expenses', expense('e1', 't1', { paidBy: 'p1', splitAmong: ['p1', 'p3'] }))
    await db.put('expenses', expense('e2', 't2', { paidBy: 'p2', splitAmong: ['p2'] }))
    expect(await travelersInUse(db, 't1', ['p2', 'p3', 'p4'])).toEqual(['p3'])
    expect(await travelersInUse(db, 't1', [])).toEqual([])
  })
})

describe('분류 관리', () => {
  it('처음 읽으면 기본 분류 9개가 순서대로 채워진다', async () => {
    const list = await listCategories(db)
    expect(list.map((c) => c.name)).toEqual(['항공', '숙소', '교통', '식비', '카페·간식', '쇼핑', '관광·입장료', '통신', '기타'])
    expect(list.every((c) => c.isDefault)).toBe(true)
    expect(DEFAULT_CATEGORIES).toHaveLength(9)
  })

  it('사용자 분류를 끝에 더하고, 같은 이름이나 빈 이름은 거부한다', async () => {
    const added = await addCategory(db, '  선물 ', '#E05A8A')
    expect(added.name).toBe('선물')
    expect((await listCategories(db)).at(-1)!.id).toBe(added.id)
    await expect(addCategory(db, '선물', '#E05A8A')).rejects.toThrow('같은 이름')
    await expect(addCategory(db, '식비', '#E05A8A')).rejects.toThrow('같은 이름')
    await expect(addCategory(db, '   ', '#E05A8A')).rejects.toThrow('이름을')
  })

  it('사용자 분류만 이름·색을 바꾼다', async () => {
    const added = await addCategory(db, '선물', '#E05A8A')
    await updateCategory(db, added.id, { name: '기념품', color: '#1FA98B' })
    expect(await db.get('categories', added.id)).toMatchObject({ name: '기념품', color: '#1FA98B' })
    await expect(updateCategory(db, 'food', { name: '밥', color: '#000000' })).rejects.toThrow('기본 분류')
  })

  it('순서를 위아래로 바꾸고 끝에서는 그대로 둔다', async () => {
    await moveCategory(db, 'lodging', -1)
    expect((await listCategories(db)).slice(0, 2).map((c) => c.id)).toEqual(['lodging', 'flight'])
    await moveCategory(db, 'lodging', -1)
    expect((await listCategories(db))[0]!.id).toBe('lodging')
    await moveCategory(db, 'etc', 1)
    expect((await listCategories(db)).at(-1)!.id).toBe('etc')
  })

  it('기본 분류와 지출이 쓰는 분류는 지우지 않는다', async () => {
    const used = await addCategory(db, '선물', '#E05A8A')
    const unused = await addCategory(db, '팁', '#A7B0BA')
    await db.put('expenses', expense('e1', 't1', { categoryId: used.id }))
    await db.put('expenses', expense('e2', 't1', { categoryId: used.id }))

    await expect(deleteCategory(db, 'food')).rejects.toThrow('기본 분류')
    const err = await deleteCategory(db, used.id).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(CategoryInUseError)
    expect((err as CategoryInUseError).count).toBe(2)
    expect(await db.get('categories', used.id)).toBeDefined()

    await deleteCategory(db, unused.id)
    expect(await db.get('categories', unused.id)).toBeUndefined()
  })
})
