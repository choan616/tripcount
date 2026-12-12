// S5 지출 목록의 묶음 — 분류별·일정별·날짜별로 나누고 묶음마다 합계를 낸다. 날짜 없는(계획 중) 여행의 지출도 여기서는 다 보인다 (F-22)
import type { Category, Expense, ScheduleItem } from '../db/schema.ts'
import { sumSpending, type SpendingTotal } from './convert.ts'

export type GroupBy = 'category' | 'schedule' | 'date'

export const GROUP_BY_LABEL: Readonly<Record<GroupBy, string>> = { category: '분류', schedule: '일정', date: '날짜' }

export interface ExpenseGroup {
  key: string
  title: string
  /** 분류 색. 분류 묶음에만 */
  color?: string
  /** 일정 묶음의 날짜, 날짜 묶음은 비움 */
  date?: string
  expenses: Expense[]
  total: SpendingTotal
}

const byTime = (a: Expense, b: Expense): number => (a.spentAt < b.spentAt ? -1 : a.spentAt > b.spentAt ? 1 : 0)

function finish(groups: Map<string, Omit<ExpenseGroup, 'total'>>, order: readonly string[]): ExpenseGroup[] {
  return order
    .filter((k) => groups.has(k))
    .map((k) => {
      const g = groups.get(k)!
      const expenses = [...g.expenses].sort(byTime)
      return { ...g, expenses, total: sumSpending(expenses) }
    })
}

/**
 * 분류: 분류 순서대로, 지워진 분류는 끝에 '분류 없음'.
 * 일정: 일정 날짜·시작 시각·순서대로, 일정이 없거나 지워진 일정의 지출은 끝에 '미배정'.
 * 날짜: 지출 날짜 순서대로. 빈 묶음은 내지 않는다
 */
export function groupExpenses(expenses: readonly Expense[], by: GroupBy, categories: readonly Category[], items: readonly ScheduleItem[]): ExpenseGroup[] {
  const groups = new Map<string, Omit<ExpenseGroup, 'total'>>()
  const put = (key: string, init: () => Omit<ExpenseGroup, 'total' | 'expenses'>, e: Expense): void => {
    const g = groups.get(key) ?? { ...init(), expenses: [] }
    g.expenses.push(e)
    groups.set(key, g)
  }

  if (by === 'category') {
    const known = new Map(categories.map((c) => [c.id, c] as const))
    for (const e of expenses) {
      const c = known.get(e.categoryId)
      if (c === undefined) put('?', () => ({ key: '?', title: '분류 없음' }), e)
      else put(c.id, () => ({ key: c.id, title: c.name, color: c.color }), e)
    }
    const order = [...categories].sort((a, b) => a.order - b.order).map((c) => c.id)
    return finish(groups, [...order, '?'])
  }

  if (by === 'schedule') {
    const known = new Map(items.map((i) => [i.id, i] as const))
    for (const e of expenses) {
      const item = e.scheduleItemId === undefined ? undefined : known.get(e.scheduleItemId)
      if (item === undefined) put('', () => ({ key: '', title: '미배정' }), e)
      else put(item.id, () => ({ key: item.id, title: item.title, date: item.date }), e)
    }
    const order = [...items]
      .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.startTime ?? '') !== (b.startTime ?? '') ? ((a.startTime ?? '') < (b.startTime ?? '') ? -1 : 1) : a.order - b.order))
      .map((i) => i.id)
    return finish(groups, [...order, ''])
  }

  for (const e of expenses) {
    const day = e.spentAt.slice(0, 10)
    put(day, () => ({ key: day, title: day }), e)
  }
  return finish(groups, [...groups.keys()].sort())
}
