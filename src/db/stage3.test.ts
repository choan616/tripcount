// 단계 3 저장 동작 고정 — 환율 캐시·공급원 고르기·오프라인 대체, 지출 삭제 때 영수증 함께 지우기
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeTripCountDB, DB_NAME, openTripCountDB, type TripCountDatabase } from './index.ts'
import type { Expense } from './schema.ts'
import { deleteExpense, listExpenses } from './expenses.ts'
import { getRate, loadRateProvider, saveManualRate, saveRateProvider } from '../rates/rates.ts'
import type { FetchLike } from '../rates/providers.ts'

function rawDelete(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(new Error('DB 삭제 실패'))
  })
}

function respond(body: unknown, ok = true): FetchLike & ReturnType<typeof vi.fn> {
  return vi.fn(async () => ({ ok, json: async () => body })) as unknown as FetchLike & ReturnType<typeof vi.fn>
}

const failing = vi.fn(async () => {
  throw new Error('offline')
}) as unknown as FetchLike

function expense(id: string, tripId: string, spentAt: string): Expense {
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
    spentAt,
    source: 'manual',
    createdAt: spentAt,
  }
}

let db: TripCountDatabase

beforeEach(async () => {
  db = await openTripCountDB()
})

afterEach(async () => {
  await closeTripCountDB()
  await rawDelete()
})

describe('환율', () => {
  const today = '2026-12-12'

  it('Frankfurter 에서 그날 값을 받아 캐시에 남기고, 두 번째는 부르지 않는다', async () => {
    const fetchImpl = respond([{ date: '2026-12-05', base: 'JPY', quote: 'KRW', rate: 8.2083 }])
    const first = await getRate(db, '2026-12-05', 'JPY', 'KRW', { provider: 'frankfurter', today, fetchImpl, apiKey: null })
    expect(first).toEqual({ rate: 8.2083, date: '2026-12-05', source: 'api', stale: false })
    const url = String(fetchImpl.mock.calls[0]?.[0])
    expect(url).toContain('https://api.frankfurter.dev/v2/rates?')
    expect(url).toContain('base=JPY')
    expect(url).toContain('quotes=KRW')
    expect(url).toContain('date=2026-12-05')
    const second = await getRate(db, '2026-12-05', 'JPY', 'KRW', { provider: 'frankfurter', today, fetchImpl, apiKey: null })
    expect(second?.rate).toBe(8.2083)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('주말에 직전 영업일 값이 와도 지출한 날짜로 저장한다', async () => {
    const fetchImpl = respond([{ date: '2026-12-04', base: 'TWD', quote: 'KRW', rate: 44.1 }])
    const found = await getRate(db, '2026-12-06', 'TWD', 'KRW', { provider: 'frankfurter', today, fetchImpl, apiKey: null })
    expect(found?.date).toBe('2026-12-06')
    expect(await db.get('exchangeRates', ['2026-12-06', 'TWD', 'KRW'])).toBeDefined()
  })

  it('미래 날짜는 최신 값을 받고 그 값의 날짜를 알린다', async () => {
    const fetchImpl = respond([{ date: '2026-12-11', base: 'EUR', quote: 'KRW', rate: 1530 }])
    const found = await getRate(db, '2026-12-20', 'EUR', 'KRW', { provider: 'frankfurter', today, fetchImpl, apiKey: null })
    expect(String(fetchImpl.mock.calls[0]?.[0])).not.toContain('date=')
    expect(found).toEqual({ rate: 1530, date: '2026-12-11', source: 'api', stale: true })
  })

  it('키 경로는 오늘 환율에만 쓰고 지난 날짜는 Frankfurter 로 받는다', async () => {
    const keyed = respond({ result: 'success', conversion_rate: 9.4 })
    const todayRate = await getRate(db, today, 'JPY', 'KRW', { provider: 'exchangerate-api', today, fetchImpl: keyed, apiKey: 'test-key' })
    expect(todayRate?.rate).toBe(9.4)
    expect(String(keyed.mock.calls[0]?.[0])).toContain('v6.exchangerate-api.com')

    const past = respond([{ date: '2026-12-01', base: 'JPY', quote: 'KRW', rate: 8.1 }])
    await getRate(db, '2026-12-01', 'JPY', 'KRW', { provider: 'exchangerate-api', today, fetchImpl: past, apiKey: 'test-key' })
    expect(String(past.mock.calls[0]?.[0])).toContain('frankfurter')
  })

  it('공급원이 안 되면 가장 가까운 이전 캐시를 stale 로 준다', async () => {
    await saveManualRate(db, '2026-12-01', 'JPY', 'KRW', 9.1)
    await saveManualRate(db, '2026-12-10', 'JPY', 'KRW', 9.3)
    await saveManualRate(db, '2026-12-20', 'JPY', 'KRW', 9.5)
    const found = await getRate(db, '2026-12-15', 'JPY', 'KRW', { provider: 'frankfurter', today, fetchImpl: failing, apiKey: null })
    expect(found).toEqual({ rate: 9.3, date: '2026-12-10', source: 'manual', stale: true })
  })

  it('이전 캐시가 없으면 가장 이른 뒤 캐시, 아무것도 없으면 null', async () => {
    expect(await getRate(db, '2026-12-15', 'JPY', 'KRW', { provider: 'frankfurter', today, fetchImpl: failing, apiKey: null })).toBeNull()
    await saveManualRate(db, '2026-12-20', 'JPY', 'KRW', 9.5)
    const found = await getRate(db, '2026-12-15', 'JPY', 'KRW', { provider: 'frankfurter', today, fetchImpl: failing, apiKey: null })
    expect(found?.date).toBe('2026-12-20')
  })

  it('직접 입력만·오프라인이면 공급원을 부르지 않는다', async () => {
    const fetchImpl = respond([])
    await getRate(db, '2026-12-05', 'JPY', 'KRW', { provider: 'manual', today, fetchImpl, apiKey: null })
    await getRate(db, '2026-12-05', 'JPY', 'KRW', { provider: 'frankfurter', today, fetchImpl, apiKey: null, online: false })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('같은 통화는 1 이고, 잘못된 응답은 실패로 본다', async () => {
    expect((await getRate(db, today, 'KRW', 'KRW', { provider: 'frankfurter', today, apiKey: null }))?.rate).toBe(1)
    const bad = respond([{ date: '2026-12-05', base: 'JPY', quote: 'KRW', rate: -1 }])
    expect(await getRate(db, '2026-12-05', 'JPY', 'KRW', { provider: 'frankfurter', today, fetchImpl: bad, apiKey: null })).toBeNull()
    const keyedError = respond({ result: 'error', 'error-type': 'invalid-key' })
    expect(await getRate(db, today, 'JPY', 'KRW', { provider: 'exchangerate-api', today, fetchImpl: keyedError, apiKey: 'x' })).toBeNull()
  })

  it('키가 없는 빌드에서는 키 경로를 골라 두어도 Frankfurter 로 돌아간다', async () => {
    expect(await loadRateProvider(db, null)).toBe('frankfurter')
    await saveRateProvider(db, 'exchangerate-api')
    expect(await loadRateProvider(db, null)).toBe('frankfurter')
    expect(await loadRateProvider(db, 'k')).toBe('exchangerate-api')
    await saveRateProvider(db, 'manual')
    expect(await loadRateProvider(db, null)).toBe('manual')
  })
})

describe('지출', () => {
  it('여행별로 시간순으로 읽고, 지우면 그 지출의 영수증만 함께 지운다', async () => {
    await db.put('expenses', expense('e2', 't1', '2026-12-18T15:00'))
    await db.put('expenses', expense('e1', 't1', '2026-12-18T09:00'))
    await db.put('expenses', expense('e3', 't2', '2026-12-18T10:00'))
    await db.put('receipts', { id: 'r1', expenseId: 'e1', image: new Blob(['x']), ocrText: '', ocrConfidence: 0, parsedFields: {}, createdAt: '2026-12-18T09:00' })
    await db.put('receipts', { id: 'r2', expenseId: 'e2', image: new Blob(['x']), ocrText: '', ocrConfidence: 0, parsedFields: {}, createdAt: '2026-12-18T15:00' })
    expect((await listExpenses(db, 't1')).map((e) => e.id)).toEqual(['e1', 'e2'])
    await deleteExpense(db, 'e1')
    expect((await listExpenses(db, 't1')).map((e) => e.id)).toEqual(['e2'])
    expect(await db.get('receipts', 'r1')).toBeUndefined()
    expect(await db.get('receipts', 'r2')).toBeDefined()
  })
})
