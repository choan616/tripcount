// S5 지출 묶음 테스트 — 분류·일정·날짜 묶음의 순서와 합계, 미배정·분류 없음
import { describe, expect, it } from 'vitest'
import type { Category, Expense, ScheduleItem } from '../db/schema.ts'
import { groupExpenses } from './groups.ts'

const categories: Category[] = [
  { id: 'food', name: '식비', icon: '', color: '#f00', isDefault: true, order: 1 },
  { id: 'transit', name: '교통', icon: '', color: '#0f0', isDefault: true, order: 0 },
]
const items: ScheduleItem[] = [
  { id: 'b', tripId: 't', date: '2026-03-12', startTime: '18:00', title: '저녁', order: 1 },
  { id: 'a', tripId: 't', date: '2026-03-12', startTime: '12:00', title: '점심', order: 0 },
]

function e(id: string, spentAt: string, patch: { [K in keyof Expense]?: Expense[K] | undefined } = {}): Expense {
  return { id, tripId: 't', amount: 1000, currency: 'JPY', amountHome: 9000, paidBy: 'p', splitAmong: ['p'], categoryId: 'food', paymentMethod: 'cash', phase: 'trip', spentAt, source: 'manual', createdAt: spentAt, ...patch } as Expense
}

const expenses = [
  e('1', '2026-03-12T19:00', { scheduleItemId: 'b' }),
  e('2', '2026-03-12T12:10', { scheduleItemId: 'a', categoryId: 'transit' }),
  e('3', '2026-03-11T09:00', { amountHome: undefined, paymentMethod: 'card' }),
  e('4', '2026-03-13T09:00', { categoryId: 'gone', scheduleItemId: 'deleted' }),
]

describe('groupExpenses', () => {
  it('분류 순서대로 묶고 지워진 분류는 끝에 둔다', () => {
    const g = groupExpenses(expenses, 'category', categories, items)
    expect(g.map((x) => x.title)).toEqual(['교통', '식비', '분류 없음'])
    expect(g[1]!.expenses.map((x) => x.id)).toEqual(['3', '1'])
    expect(g[1]!.total.home).toBe(9000)
    expect(g[1]!.total.unconfirmed.get('JPY')).toBe(1000)
  })

  it('일정 시각 순서대로 묶고 일정 없는 지출은 끝의 미배정에 모은다', () => {
    const g = groupExpenses(expenses, 'schedule', categories, items)
    expect(g.map((x) => x.title)).toEqual(['점심', '저녁', '미배정'])
    expect(g[2]!.expenses.map((x) => x.id)).toEqual(['3', '4'])
  })

  it('날짜순으로 묶는다', () => {
    const g = groupExpenses(expenses, 'date', categories, items)
    expect(g.map((x) => x.key)).toEqual(['2026-03-11', '2026-03-12', '2026-03-13'])
    expect(g[1]!.total.count).toBe(2)
  })
})
