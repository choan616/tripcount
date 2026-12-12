// 영수증 카드 저장 테스트 — 지출과 영수증이 함께 들어가고, 외화 현금은 캐시된 환율로 원화가 붙는다
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { closeTripCountDB, DB_NAME, openTripCountDB, type TripCountDatabase } from '../db/index.ts'
import { draftFromParsed } from './draft.ts'
import { saveReceiptCard } from './save.ts'

let db: TripCountDatabase
beforeEach(async () => {
  db = await openTripCountDB()
})
afterEach(async () => {
  await closeTripCountDB()
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
  })
})

const trip = { id: 't1', homeCurrency: 'KRW', startDate: '2026-03-10', endDate: '2026-03-14', baseCurrency: 'JPY', travelers: [{ id: 'a', name: '나' }] }
let n = 0
const ctx = { trip, now: '2026-03-12T13:00', rateOptions: { provider: 'manual' as const, today: '2026-03-12', online: false }, newId: () => `id${++n}` }

it('외화 현금 카드는 그날 환율로 원화를 붙이고 영수증 레코드를 함께 남긴다', async () => {
  await db.put('exchangeRates', { date: '2026-03-12', base: 'JPY', quote: 'KRW', rate: 9.1, source: 'manual' })
  const parsed = {
    currency: 'JPY',
    total: { amount: 1000, confidence: 'low' as const },
    candidates: [],
    date: { value: '2026-03-12', confidence: 'high' as const },
    time: '12:00',
    merchant: null,
    paymentMethod: 'cash' as const,
  }
  const { form } = draftFromParsed(trip, [], parsed, { date: '2026-03-12', time: '12:00' })
  const image = new Blob(['x'], { type: 'image/jpeg' })
  const saved = await saveReceiptCard(db, { form, status: 'review', image, ocr: { text: '合計 1000', confidence: 70, elapsedMs: 1 }, parsed, packId: 'jp' }, ctx)
  expect(saved).toMatchObject({ amount: 1000, currency: 'JPY', rateToHome: 9.1, amountHome: 9100, source: 'ocr', needsReview: true, categoryId: 'etc' })
  const receipts = await db.getAllFromIndex('receipts', 'by-expense', saved.id)
  expect(receipts).toHaveLength(1)
  expect(receipts[0]).toMatchObject({ ocrText: '合計 1000', ocrConfidence: 70 })
  expect(receipts[0]!.parsedFields).toMatchObject({ packId: 'jp', currency: 'JPY' })
})

it('외화 카드 결제는 환율 없이 원화 미확정으로 저장한다', async () => {
  const { form } = draftFromParsed(trip, [], null, { date: '2026-03-12', time: '12:00' })
  const saved = await saveReceiptCard(db, { form: { ...form, amount: '500', paymentMethod: 'card' }, status: 'ok', image: new Blob(['x']), ocr: null, parsed: null, packId: 'jp' }, ctx)
  expect(saved.amountHome).toBeUndefined()
  expect(saved.needsReview).toBeUndefined()
})
