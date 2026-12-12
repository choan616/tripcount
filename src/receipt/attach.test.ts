// S6 사진 붙이기 테스트 — 붙이기·바꾸기·떼기가 지출과 함께 저장되고 이전 사진이 남지 않는다
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { closeTripCountDB, DB_NAME, openTripCountDB, type TripCountDatabase } from '../db/index.ts'
import type { Expense } from '../db/schema.ts'
import { saveExpenseWithPhoto } from './attach.ts'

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

const expense: Expense = {
  id: 'e1',
  tripId: 't1',
  amount: 1000,
  currency: 'KRW',
  paidBy: 'a',
  splitAmong: ['a'],
  categoryId: 'food',
  paymentMethod: 'card',
  phase: 'trip',
  spentAt: '2026-03-12T12:00',
  source: 'manual',
  createdAt: '2026-03-12T12:00',
}
const now = '2026-03-12T13:00'
const receiptsOf = (id: string) => db.getAllFromIndex('receipts', 'by-expense', id)

it('사진을 붙이면 지출과 영수증이 함께 들어간다', async () => {
  await saveExpenseWithPhoto(db, expense, { kind: 'replace', image: new Blob(['a']) }, { now, newId: () => 'r1' })
  expect(await db.get('expenses', 'e1')).toEqual(expense)
  const receipts = await receiptsOf('e1')
  expect(receipts.map((r) => r.id)).toEqual(['r1'])
  expect(receipts[0]!.ocrText).toBe('')
})

it('바꾸면 이전 사진은 지워지고, 떼면 남지 않는다. 그대로 두면 건드리지 않는다', async () => {
  await saveExpenseWithPhoto(db, expense, { kind: 'replace', image: new Blob(['a']) }, { now, newId: () => 'r1' })
  await saveExpenseWithPhoto(db, expense, { kind: 'replace', image: new Blob(['b']) }, { now, newId: () => 'r2' })
  expect((await receiptsOf('e1')).map((r) => r.id)).toEqual(['r2'])
  await saveExpenseWithPhoto(db, { ...expense, amount: 2000 }, { kind: 'keep' }, { now })
  expect((await receiptsOf('e1')).map((r) => r.id)).toEqual(['r2'])
  expect((await db.get('expenses', 'e1'))!.amount).toBe(2000)
  await saveExpenseWithPhoto(db, expense, { kind: 'remove' }, { now })
  expect(await receiptsOf('e1')).toEqual([])
})
