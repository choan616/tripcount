// 단계 3 계산 고정 — 원화 환산·합계·단계 판정·지출 폼 검사와 변환·일정 자동 연결·S3 지출 묶음
import { describe, expect, it } from 'vitest'
import type { Expense, ScheduleItem, Traveler } from '../db/schema.ts'
import { dayTabs, itemsForTab } from '../schedule/days.ts'
import { daySpending } from '../schedule/spending.ts'
import { convertMinor, sameCurrencyTotal, sumSpending } from './convert.ts'
import { expenseToForm, formatRate, formToExpense, matchScheduleItem, parseRateInput, validateExpenseForm, type ExpenseForm } from './form.ts'
import { phaseFor } from './phase.ts'

const travelers: Traveler[] = [{ id: 'p1', name: '나' }, { id: 'p2', name: '동행' }]

function expense(id: string, extra: Partial<Expense> = {}): Expense {
  return {
    id,
    tripId: 't1',
    amount: 1000,
    currency: 'JPY',
    paidBy: 'p1',
    splitAmong: ['p1'],
    categoryId: 'food',
    paymentMethod: 'cash',
    phase: 'trip',
    spentAt: '2026-12-18T12:00',
    source: 'manual',
    createdAt: '2026-12-18T12:00',
    ...extra,
  }
}

function item(id: string, date: string, startTime?: string, endTime?: string, order = 0): ScheduleItem {
  return { id, tripId: 't1', date, title: id, order, ...(startTime !== undefined && { startTime }), ...(endTime !== undefined && { endTime }) }
}

function form(extra: Partial<ExpenseForm> = {}): ExpenseForm {
  return {
    amount: '1,200',
    currency: 'JPY',
    categoryId: 'food',
    paymentMethod: 'cash',
    date: '2026-12-18',
    time: '12:30',
    scheduleItemId: '',
    phase: 'trip',
    phaseAuto: true,
    paidBy: 'p1',
    splitAmong: ['p1', 'p2'],
    excludeFromSettlement: false,
    merchant: '',
    memo: '',
    rate: '9.38',
    amountHome: '',
    taxFree: null,
    ...extra,
  }
}

const base = { id: 'e1', tripId: 't1', homeCurrency: 'KRW', now: '2026-12-18T12:31' }

describe('원화 환산·합계', () => {
  it('자릿수가 다른 통화도 주 단위 환율로 바꾼다', () => {
    expect(convertMinor(1200, 'JPY', 'KRW', 9.38)).toBe(11256)
    // 12.50 유로(1250 센트) × 1500원
    expect(convertMinor(1250, 'EUR', 'KRW', 1500)).toBe(18750)
    // 10,000원 → 달러 센트
    expect(convertMinor(10000, 'KRW', 'USD', 0.00072)).toBe(720)
  })

  it('원화 미확정은 확정 합계에 섞지 않고 통화별로 모은다', () => {
    const total = sumSpending([
      expense('a', { amountHome: 9380 }),
      expense('b', { amount: 500 }),
      expense('c', { amount: 300 }),
      expense('d', { currency: 'EUR', amount: 1250 }),
    ])
    expect(total.home).toBe(9380)
    expect(total.unconfirmed.get('JPY')).toBe(800)
    expect(total.unconfirmed.get('EUR')).toBe(1250)
    expect(total.unconfirmedCount).toBe(3)
    expect(total.count).toBe(4)
  })

  it('같은 통화만 있을 때만 현지 통화 합계를 낸다', () => {
    expect(sameCurrencyTotal([expense('a'), expense('b', { amount: 500 })])).toEqual({ currency: 'JPY', amount: 1500 })
    expect(sameCurrencyTotal([expense('a'), expense('b', { currency: 'KRW' })])).toBeNull()
    expect(sameCurrencyTotal([])).toBeNull()
  })
})

describe('지출 단계', () => {
  const trip = { startDate: '2026-12-18', endDate: '2026-12-21' }
  it('여행 날짜로 준비·여행 중·귀국 후를 정한다', () => {
    expect(phaseFor(trip, '2026-12-01')).toBe('prep')
    expect(phaseFor(trip, '2026-12-18')).toBe('trip')
    expect(phaseFor(trip, '2026-12-21')).toBe('trip')
    expect(phaseFor(trip, '2026-12-22')).toBe('after')
  })
  it('날짜가 없는 여행의 지출은 준비 단계다', () => {
    expect(phaseFor({}, '2026-12-18')).toBe('prep')
  })
})

describe('지출 폼', () => {
  it('환율 입력은 쉼표를 무시하고 양수만 받는다', () => {
    expect(parseRateInput('1,500.5')).toBe(1500.5)
    expect(parseRateInput('0')).toBeNull()
    expect(parseRateInput('abc')).toBeNull()
    expect(formatRate(9.3812)).toBe('9.38')
    expect(formatRate(0.10661)).toBe('0.1066')
  })

  it('빈 금액·시간·나눌 사람·잘못된 환율을 막는다', () => {
    const errors = validateExpenseForm(form({ amount: '', time: '', splitAmong: [], rate: '9.3.8' }), 'KRW', travelers)
    expect(Object.keys(errors).sort()).toEqual(['amount', 'rate', 'splitAmong', 'time'])
    expect(validateExpenseForm(form(), 'KRW', travelers)).toEqual({})
    expect(validateExpenseForm(form({ amount: '0' }), 'KRW', travelers).amount).toBeDefined()
    expect(validateExpenseForm(form({ paidBy: 'zz' }), 'KRW', travelers).paidBy).toBeDefined()
  })

  it('외화 현금은 환율로 원화를 계산해 환율과 함께 남긴다', () => {
    const e = formToExpense(form(), base)
    expect(e.amount).toBe(1200)
    expect(e.rateToHome).toBe(9.38)
    expect(e.amountHome).toBe(11256)
    expect(e.spentAt).toBe('2026-12-18T12:30')
    expect(e.scheduleItemId).toBeUndefined()
  })

  it('환율 없는 외화 현금과 명세서 원화 없는 카드는 원화 미확정으로 남는다', () => {
    const cash = formToExpense(form({ rate: '' }), base)
    expect(cash.amountHome).toBeUndefined()
    expect(cash.rateToHome).toBeUndefined()
    const card = formToExpense(form({ paymentMethod: 'card', rate: '9.38' }), base)
    expect(card.amountHome).toBeUndefined()
    expect(card.rateToHome).toBeUndefined()
    const stated = formToExpense(form({ paymentMethod: 'card', amountHome: '11,400' }), base)
    expect(stated.amountHome).toBe(11400)
    expect(stated.rateToHome).toBeUndefined()
  })

  it('원화 지출은 결제수단과 상관없이 금액이 곧 원화다', () => {
    const e = formToExpense(form({ currency: 'KRW', amount: '15,000', paymentMethod: 'card', rate: '' }), base)
    expect(e.amountHome).toBe(15000)
    expect(e.rateToHome).toBe(1)
  })

  it('고칠 때 만든 시각·출처·동기화 표시는 지키고 검토 표시는 지운다', () => {
    const existing = expense('e1', { source: 'ocr', createdAt: '2026-12-10T09:00', syncedAt: '2026-12-11T00:00', needsReview: true })
    const e = formToExpense(form({ scheduleItemId: 's1', merchant: ' 이치란 ' }), base, existing)
    expect(e.source).toBe('ocr')
    expect(e.createdAt).toBe('2026-12-10T09:00')
    expect(e.syncedAt).toBe('2026-12-11T00:00')
    expect(e.needsReview).toBeUndefined()
    expect(e.scheduleItemId).toBe('s1')
    expect(e.merchant).toBe('이치란')
  })

  it('저장한 지출을 폼으로 되돌리면 같은 지출이 나온다', () => {
    const saved = formToExpense(form({ scheduleItemId: 's1', memo: '점심' }), base)
    const again = formToExpense(expenseToForm(saved, 'KRW'), base, saved)
    expect(again).toEqual(saved)
  })

  it('정산에서 빼기는 켰을 때만 남고, 폼으로 되돌려도 유지된다', () => {
    expect(formToExpense(form(), base).excludeFromSettlement).toBeUndefined()
    const saved = formToExpense(form({ excludeFromSettlement: true }), base)
    expect(saved.excludeFromSettlement).toBe(true)
    expect(expenseToForm(saved, 'KRW').excludeFromSettlement).toBe(true)
    expect(formToExpense(expenseToForm(saved, 'KRW'), base, saved)).toEqual(saved)
  })

  it('지출 시각이 시작·끝 사이에 드는 그날 일정을 고른다', () => {
    const items = [
      item('lunch', '2026-12-18', '12:00', '13:00', 1),
      item('walk', '2026-12-18', '11:30', '14:00', 0),
      item('open', '2026-12-18', '12:00'),
      item('other', '2026-12-19', '12:00', '13:00'),
    ]
    expect(matchScheduleItem(items, '2026-12-18', '12:30')).toBe('walk')
    expect(matchScheduleItem(items, '2026-12-18', '13:30')).toBe('walk')
    expect(matchScheduleItem(items, '2026-12-18', '15:00')).toBe('')
    expect(matchScheduleItem(items, '2026-12-20', '12:30')).toBe('')
  })
})

describe('S3 지출 묶음', () => {
  const trip = { startDate: '2026-12-18', endDate: '2026-12-19' }
  const items = [item('s1', '2026-12-18', '12:00', '13:00'), item('s2', '2026-12-19', '09:00', '10:00')]

  it('일정에 붙은 지출은 일정을 따라가고 나머지는 날짜의 미배정에 모인다', () => {
    const tabs = dayTabs(trip, items)
    const day1 = tabs.find((t) => t.key === '2026-12-18')!
    const expenses = [
      expense('a', { scheduleItemId: 's1', spentAt: '2026-12-18T12:40', amountHome: 4690 }),
      // 다음 날 썼어도 1일차 일정에 붙였으면 1일차에 보인다
      expense('b', { scheduleItemId: 's1', spentAt: '2026-12-19T08:00', amount: 300 }),
      expense('c', { spentAt: '2026-12-18T20:00', amountHome: 1000 }),
      // 지워진 일정을 가리키면 미배정으로
      expense('d', { scheduleItemId: 'gone', spentAt: '2026-12-18T21:00', amountHome: 500 }),
      expense('e', { spentAt: '2026-12-19T12:00' }),
    ]
    const result = daySpending(day1, tabs, itemsForTab(day1, tabs, items), items, expenses)
    expect(result.byItem.get('s1')?.map((e) => e.id)).toEqual(['a', 'b'])
    expect(result.unassigned.map((e) => e.id)).toEqual(['c', 'd'])
    expect(result.total.home).toBe(6190)
    expect(result.total.unconfirmed.get('JPY')).toBe(300)
  })

  it('여행 칩 어디에도 안 드는 날의 지출을 숨기지 않는다', () => {
    const late = item('late', '2026-12-25')
    const all = [...items, late]
    const tabs = dayTabs(trip, all)
    const outside = tabs.find((t) => t.key === 'outside')!
    const result = daySpending(outside, tabs, itemsForTab(outside, tabs, all), all, [expense('x', { spentAt: '2026-12-25T10:00' })])
    expect(result.unassigned.map((e) => e.id)).toEqual(['x'])
  })
})
