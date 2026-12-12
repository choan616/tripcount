// IndexedDB 스키마 고정 — 스토어·인덱스 구성과 재접속 후 데이터 유지를 확인한다
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openDB, type IDBPDatabase } from 'idb'
import {
  closeTripCountDB,
  DB_NAME,
  DB_VERSION,
  migrations,
  openTripCountDB,
  runMigrations,
  tripRange,
  type Migration,
} from './index.ts'
import type { Expense, Trip } from './schema.ts'

/** 스토어마다 있어야 하는 인덱스. 여기를 고치면 upgrade 블록도 같이 고친다 */
const EXPECTED: Record<string, string[]> = {
  trips: ['by-startDate'],
  scheduleItems: ['by-trip-date'],
  expenses: ['by-trip-spentAt', 'by-trip-category', 'by-schedule'],
  receipts: ['by-expense'],
  categories: ['by-order'],
  merchantRules: [],
  exchangeRates: [],
  settings: [],
}

const trip: Trip = {
  id: 't1',
  name: '오사카 4일',
  startDate: '2026-12-18',
  endDate: '2026-12-21',
  countries: ['JP'],
  baseCurrency: 'JPY',
  homeCurrency: 'KRW',
  budget: 800_000,
  travelers: [{ id: 'p1', name: '나' }],
  createdAt: '2026-12-11T10:00',
}

function expense(id: string, spentAt: string, amount: number): Expense {
  return {
    id,
    tripId: 't1',
    amount,
    currency: 'JPY',
    rateToHome: 9.4,
    amountHome: Math.round(amount * 9.4),
    paidBy: 'p1',
    splitAmong: ['p1'],
    categoryId: 'food',
    paymentMethod: 'cash',
    phase: 'trip',
    spentAt,
    source: 'manual',
    createdAt: '2026-12-18T15:00',
  }
}

function rawDelete(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(new Error('DB 삭제 실패'))
  })
}

/** idb 를 거치지 않고 지정한 버전으로 한 번 열었다 닫는다 */
function rawOpen(version: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, version)
    req.onsuccess = () => {
      req.result.close()
      resolve()
    }
    req.onerror = () => reject(new Error('DB 열기 실패'))
  })
}

afterEach(async () => {
  await closeTripCountDB()
  await rawDelete()
})

describe('openTripCountDB', () => {
  it('DB_VERSION 으로 열고 스토어와 인덱스를 모두 만든다', async () => {
    const db = await openTripCountDB()
    expect(db.version).toBe(DB_VERSION)
    expect([...db.objectStoreNames].sort()).toEqual(Object.keys(EXPECTED).sort())

    const tx = db.transaction([...db.objectStoreNames])
    for (const [store, indexes] of Object.entries(EXPECTED)) {
      const names = [...tx.objectStore(store as 'trips').indexNames].sort()
      expect(names, store).toEqual([...indexes].sort())
    }
  })

  it('같은 연결을 돌려 쓴다', async () => {
    expect(await openTripCountDB()).toBe(await openTripCountDB())
  })

  it('닫고 다시 열어도 데이터가 남는다', async () => {
    const first = await openTripCountDB()
    await first.put('trips', trip)
    await closeTripCountDB()

    const again = await openTripCountDB()
    expect(again.version).toBe(DB_VERSION)
    expect(await again.get('trips', 't1')).toEqual(trip)
  })

  it('날짜 구간으로 지출을 훑는다', async () => {
    const db = await openTripCountDB()
    await Promise.all([
      db.put('expenses', expense('e1', '2026-12-18T09:10', 480)),
      db.put('expenses', expense('e2', '2026-12-18T19:40', 3_200)),
      db.put('expenses', expense('e3', '2026-12-19T12:00', 1_100)),
    ])

    const day = await db.getAllFromIndex(
      'expenses',
      'by-trip-spentAt',
      IDBKeyRange.bound(['t1', '2026-12-18T00:00'], ['t1', '2026-12-18T23:59']),
    )
    expect(day.map((e) => e.id)).toEqual(['e1', 'e2'])
    expect(day.reduce((sum, e) => sum + e.amount, 0)).toBe(3_680)
  })

  it('열기에 실패해도 다음 호출이 다시 연다', async () => {
    // 더 높은 버전이 이미 있으면 DB_VERSION 으로 여는 쪽이 VersionError 로 거부된다
    await rawOpen(DB_VERSION + 1)
    await expect(openTripCountDB()).rejects.toThrow()

    await rawDelete()
    const db = await openTripCountDB()
    expect(db.version).toBe(DB_VERSION)
  })

  it('tripRange 로 여행 하나의 지출과 일정을 빠짐없이 고른다', async () => {
    const db = await openTripCountDB()
    await Promise.all([
      db.put('expenses', expense('e1', '2026-12-18T09:10', 480)),
      db.put('expenses', expense('e2', '2026-12-21T23:59', 3_200)),
      db.put('expenses', { ...expense('x1', '2026-12-19T12:00', 1_100), tripId: 't10' }),
      db.put('scheduleItems', { id: 's1', tripId: 't1', date: '2026-12-18', title: '도톤보리', order: 0 }),
      db.put('scheduleItems', { id: 's2', tripId: 't10', date: '2026-12-18', title: '다른 여행', order: 0 }),
    ])

    const spent = await db.getAllFromIndex('expenses', 'by-trip-spentAt', tripRange('t1'))
    expect(spent.map((e) => e.id)).toEqual(['e1', 'e2'])
    const items = await db.getAllFromIndex('scheduleItems', 'by-trip-date', tripRange('t1'))
    expect(items.map((i) => i.id)).toEqual(['s1'])
  })

  it('환율은 날짜·기준·대상 복합 키로 한 건만 남는다', async () => {
    const db = await openTripCountDB()
    const row = { date: '2026-12-18', base: 'JPY', quote: 'KRW', rate: 9.4, source: 'api' } as const
    await db.put('exchangeRates', row)
    await db.put('exchangeRates', { ...row, rate: 9.42, source: 'manual' })

    expect(await db.count('exchangeRates')).toBe(1)
    expect(await db.get('exchangeRates', ['2026-12-18', 'JPY', 'KRW'])).toMatchObject({ rate: 9.42 })
  })
})

/** 마이그레이션 목록의 앞 version 개만 돌려 그 버전으로 연다. 구버전 기기를 흉내 낸다 */
function openAt(version: number, list: readonly Migration[] = migrations): Promise<IDBPDatabase> {
  return openDB(DB_NAME, version, {
    upgrade(db, oldVersion, newVersion, tx) {
      runMigrations(db, tx, oldVersion, newVersion ?? version, list)
    },
  })
}

describe('마이그레이션', () => {
  it('구버전 DB 에 블록을 덧붙여 올리면 데이터가 남고 새 인덱스가 생긴다', async () => {
    const old = await openAt(DB_VERSION)
    await old.put('trips', trip)
    await old.put('expenses', { ...expense('e1', '2026-12-18T09:10', 480), merchant: '로손' })
    old.close()

    // 다음 버전에서 덧붙일 블록 하나를 흉내 낸다
    const addMerchantIndex: Migration = (_db, tx) => {
      tx.objectStore('expenses').createIndex('by-merchant', 'merchant')
    }
    const next = await openAt(DB_VERSION + 1, [...migrations, addMerchantIndex])

    expect(next.version).toBe(DB_VERSION + 1)
    expect(await next.get('trips', 't1')).toEqual(trip)
    expect([...next.transaction('expenses').store.indexNames]).toContain('by-merchant')
    const hits = await next.getAllFromIndex('expenses', 'by-merchant', '로손')
    expect(hits.map((e: Expense) => e.id)).toEqual(['e1'])
    next.close()
  })
})

describe('v1 에서 v2 로', () => {
  it('데이터는 남기고 단일 by-trip 인덱스만 뺀다', async () => {
    const v1 = await openAt(1)
    await v1.put('trips', trip)
    await v1.put('expenses', expense('e1', '2026-12-18T09:10', 480))
    v1.close()

    const db = await openTripCountDB()
    expect(await db.get('trips', 't1')).toEqual(trip)
    expect(await db.getAllFromIndex('expenses', 'by-trip-spentAt', tripRange('t1'))).toHaveLength(1)
    const tx = db.transaction(['expenses', 'scheduleItems'])
    expect([...tx.objectStore('expenses').indexNames]).not.toContain('by-trip')
    expect([...tx.objectStore('scheduleItems').indexNames]).not.toContain('by-trip')
  })
})

describe('다른 탭이 새 버전으로 올릴 때', () => {
  it('연결을 내주고, 새로고침 전까지 다시 열지 않는다', async () => {
    // 표시는 모듈 상태라 새로고침으로만 풀린다. 다른 테스트에 번지지 않게 모듈을 새로 받는다
    vi.resetModules()
    const tab = await import('./index.ts')
    await tab.openTripCountDB()
    expect(tab.isReloadRequired()).toBe(false)

    // 다른 탭: 한 버전 위로 연다. 이 탭이 연결을 닫아야 열린다
    await rawOpen(DB_VERSION + 1)

    expect(tab.isReloadRequired()).toBe(true)
    await expect(tab.openTripCountDB()).rejects.toBeInstanceOf(tab.ReloadRequiredError)
  })
})
