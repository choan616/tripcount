// 면세 지출 테스트 — 문구 찾기, 저장 모양, 세관 확인 보존, 여권별 묶기, 확인 표시 저장
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { setTaxFreeChecked } from '../db/expenses.ts'
import { openTripCountDB } from '../db/index.ts'
import type { Expense, TaxFree } from '../db/schema.ts'
import { travelersInUse } from '../db/trips.ts'
import { expenseToForm, formToExpense } from './form.ts'
import { groupByPassport, mentionsTaxFree, toTaxFree, uncheckedCount, usesTaxFree } from './taxFree.ts'

function expense(id: string, taxFree?: TaxFree): Expense {
  return {
    id, tripId: 't1', amount: 5500, currency: 'JPY', paidBy: 'a', splitAmong: ['a', 'b'], categoryId: 'shopping', paymentMethod: 'card',
    phase: 'trip', spentAt: `2027-01-23T1${id.slice(-1)}:00`, source: 'ocr', createdAt: '2027-01-23T20:00', ...(taxFree !== undefined && { taxFree }),
  }
}
const travelers = [{ id: 'a', name: '초안' }, { id: 'b', name: '민지' }]

describe('면세 지출', () => {
  it('일본이 든 여행에서만 칸을 보인다', () => {
    expect(usesTaxFree({ countries: ['JP'] })).toBe(true)
    expect(usesTaxFree({ countries: ['KR', 'jp'] })).toBe(true)
    expect(usesTaxFree({ countries: ['TW'] })).toBe(false)
  })

  it('면세 문구는 글자 사이 공백과 전각을 넘겨 찾고, 비과세·보통 영수증은 찾지 않는다', () => {
    expect(mentionsTaxFree('ドラッグ\n免 税 対象 ¥5,500')).toBe(true)
    expect(mentionsTaxFree('ＴＡＸ ＦＲＥＥ')).toBe(true)
    expect(mentionsTaxFree('Tax-Refund QR')).toBe(true)
    expect(mentionsTaxFree('合計 ¥1,200\n内消費税等 ¥88 非課税')).toBe(false)
  })

  it('폼을 거쳐도 여권 주인·환급 등록이 남고 세관 확인은 지워지지 않는다', () => {
    const base = { id: 'e1', tripId: 't1', homeCurrency: 'KRW', now: '2027-01-23T20:00' }
    const saved = expense('e1', { passport: 'b', registered: true, checked: true })
    const again = formToExpense(expenseToForm(saved, 'KRW'), base, saved)
    expect(again.taxFree).toEqual({ passport: 'b', registered: true, checked: true })
    expect(formToExpense({ ...expenseToForm(saved, 'KRW'), taxFree: null }, base, saved).taxFree).toBeUndefined()
    expect('taxFree' in formToExpense(expenseToForm(expense('e2'), 'KRW'), base)).toBe(false)
  })

  it('여권 주인을 바꾸면 세관 확인을 다시 받아야 한다', () => {
    expect(toTaxFree({ passport: 'a', registered: false }, { passport: 'b', checked: true })).toEqual({ passport: 'a' })
  })

  it('여권별로 묶고, 목록에 없는 사람 것은 따로 모은다', () => {
    const list = [expense('e1', { passport: 'b' }), expense('e2'), expense('e3', { passport: 'a', checked: true }), expense('e4', { passport: 'x' })]
    expect(groupByPassport(list, travelers).map((g) => [g.traveler?.name ?? null, g.expenses.map((e) => e.id)])).toEqual([['초안', ['e3']], ['민지', ['e1']], [null, ['e4']]])
    expect(uncheckedCount(list)).toBe(2)
  })

  it('세관 확인을 켜고 끄고, 면세가 아닌 지출은 건드리지 않는다', async () => {
    const db = await openTripCountDB()
    await db.put('expenses', expense('e1', { passport: 'b', registered: true }))
    await db.put('expenses', expense('e2'))
    await setTaxFreeChecked(db, ['e1', 'e2', 'none'], true)
    expect((await db.get('expenses', 'e1'))?.taxFree).toEqual({ passport: 'b', registered: true, checked: true })
    expect(await db.get('expenses', 'e2')).toEqual(expense('e2'))
    await setTaxFreeChecked(db, ['e1'], false)
    expect((await db.get('expenses', 'e1'))?.taxFree).toEqual({ passport: 'b', registered: true })
  })

  it('면세 여권 주인인 동행자는 뺄 수 없다', async () => {
    const db = await openTripCountDB()
    await db.put('expenses', { ...expense('e5', { passport: 'c' }), tripId: 't9' })
    expect(await travelersInUse(db, 't9', ['c', 'd'])).toEqual(['c'])
  })
})
