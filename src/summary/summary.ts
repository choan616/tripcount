// S9 결산 계산 — 분류별 비율, 여행 중 일자별 합계, 결제수단·단계별 합계. 원화가 정해진 지출만 차트에 넣는다 (F-14)
import type { Category, Expense, ExpensePhase, IsoDate, MinorAmount, PaymentMethod, Trip } from '../db/schema.ts'
import { sumSpending, type SpendingTotal } from '../expense/convert.ts'
import { currencyExponent, formatMinorNumber } from '../money.ts'
import { eachDay } from '../trip/dates.ts'

export interface CategoryShare {
  key: string
  name: string
  color: string
  amount: MinorAmount
  /** 0~100, 확정 합계 대비 */
  percent: number
}

/** 큰 금액 순. 0원 분류는 내지 않는다. 지워진 분류는 '분류 없음' 하나로 */
export function categoryShares(expenses: readonly Expense[], categories: readonly Category[]): CategoryShare[] {
  const known = new Map(categories.map((c) => [c.id, c] as const))
  const sums = new Map<string, CategoryShare>()
  let total = 0
  for (const e of expenses) {
    if (e.amountHome === undefined) continue
    const c = known.get(e.categoryId)
    const key = c?.id ?? '?'
    const row = sums.get(key) ?? { key, name: c?.name ?? '분류 없음', color: c?.color ?? 'var(--cat-etc)', amount: 0, percent: 0 }
    row.amount += e.amountHome
    sums.set(key, row)
    total += e.amountHome
  }
  const order = new Map(categories.map((c) => [c.id, c.order] as const))
  return [...sums.values()]
    .filter((r) => r.amount > 0)
    .map((r) => ({ ...r, percent: total > 0 ? (r.amount / total) * 100 : 0 }))
    .sort((a, b) => b.amount - a.amount || (order.get(a.key) ?? 999) - (order.get(b.key) ?? 999))
}

/** '38%', 1% 미만은 '1% 미만' */
export function percentText(percent: number): string {
  if (percent > 0 && percent < 0.5) return '1% 미만'
  return `${Math.round(percent)}%`
}

export interface DayTotal {
  date: IsoDate
  amount: MinorAmount
  /** 원화가 비어 이 날 합계에서 빠진 지출 수 */
  unconfirmedCount: number
}

/**
 * 여행 중(단계 'trip') 지출의 날짜별 확정 합계. 여행 첫날~끝날은 지출이 없어도 0 으로 둔다.
 * 단계를 손으로 '여행 중'으로 바꾼 기간 밖 날짜도 있으면 넣는다. 날짜 없는 여행은 지출 날짜만
 */
export function dailyTotals(trip: Pick<Trip, 'startDate' | 'endDate'>, expenses: readonly Expense[]): DayTotal[] {
  const days = new Map<IsoDate, DayTotal>()
  if (trip.startDate !== undefined) for (const d of eachDay(trip.startDate, trip.endDate ?? trip.startDate)) days.set(d, { date: d, amount: 0, unconfirmedCount: 0 })
  for (const e of expenses) {
    if (e.phase !== 'trip') continue
    const d = e.spentAt.slice(0, 10)
    const row = days.get(d) ?? { date: d, amount: 0, unconfirmedCount: 0 }
    if (e.amountHome === undefined) row.unconfirmedCount++
    else row.amount += e.amountHome
    days.set(d, row)
  }
  return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

export const METHOD_LABEL: Readonly<Record<PaymentMethod, string>> = { cash: '현금', card: '카드' }

/** 결제수단별 합계. 키 순서는 현금, 카드 */
export function totalsByMethod(expenses: readonly Expense[]): Record<PaymentMethod, SpendingTotal> {
  return {
    cash: sumSpending(expenses.filter((e) => e.paymentMethod === 'cash')),
    card: sumSpending(expenses.filter((e) => e.paymentMethod === 'card')),
  }
}

/** 단계별 합계. 키 순서는 준비, 여행 중, 귀국 후 */
export function totalsByPhase(expenses: readonly Expense[]): Record<ExpensePhase, SpendingTotal> {
  return {
    prep: sumSpending(expenses.filter((e) => e.phase === 'prep')),
    trip: sumSpending(expenses.filter((e) => e.phase === 'trip')),
    after: sumSpending(expenses.filter((e) => e.phase === 'after')),
  }
}

/** 막대 위 짧은 금액 — 천 단위는 k, 백만 단위는 M (시안 S9 '118k'). 천 미만은 그대로 */
export function compactAmount(minor: MinorAmount, currency: string): string {
  const major = minor / 10 ** currencyExponent(currency)
  if (major >= 1_000_000) return `${trimZero((major / 1_000_000).toFixed(1))}M`
  if (major >= 1_000) return `${Math.round(major / 1_000)}k`
  return formatMinorNumber(Math.round(minor), currency)
}

function trimZero(text: string): string {
  return text.replace(/\.0$/, '')
}
