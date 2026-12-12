// 지출 금액의 원화 환산과 합계 — 원화 미확정(카드·환율 없음)은 확정 합계에 섞지 않고 통화별로 따로 모은다 (F-12)
import type { CurrencyCode, Expense, MinorAmount } from '../db/schema.ts'
import { currencyExponent } from '../money.ts'

/**
 * 최소 단위 금액을 환율로 다른 통화의 최소 단위로 바꾼다. 결과는 반올림한 정수.
 * rate 는 주 단위끼리의 환율이다(1엔 = 9.38원 → 9.38). 자릿수 차이는 통화 표에서 읽는다
 */
export function convertMinor(amount: MinorAmount, from: CurrencyCode, to: CurrencyCode, rate: number): MinorAmount {
  const shift = currencyExponent(to) - currencyExponent(from)
  return Math.round(amount * rate * 10 ** shift)
}

export interface SpendingTotal {
  /** 원화가 정해진 지출의 홈 통화 합계 */
  home: MinorAmount
  /** 원화가 비어 있는 지출의 현지 통화별 합계 */
  unconfirmed: Map<CurrencyCode, MinorAmount>
  unconfirmedCount: number
  count: number
}

export function isUnconfirmed(expense: Pick<Expense, 'amountHome'>): boolean {
  return expense.amountHome === undefined
}

export function sumSpending(expenses: readonly Expense[]): SpendingTotal {
  const total: SpendingTotal = { home: 0, unconfirmed: new Map(), unconfirmedCount: 0, count: expenses.length }
  for (const e of expenses) {
    if (e.amountHome !== undefined) total.home += e.amountHome
    else {
      total.unconfirmed.set(e.currency, (total.unconfirmed.get(e.currency) ?? 0) + e.amount)
      total.unconfirmedCount++
    }
  }
  return total
}

/** 모두 같은 통화면 그 통화 합계, 섞였으면 null. 일정 카드는 현지 통화로 보여 주는 게 읽기 쉽다(시안 S3) */
export function sameCurrencyTotal(expenses: readonly Expense[]): { currency: CurrencyCode; amount: MinorAmount } | null {
  const first = expenses[0]
  if (first === undefined || expenses.some((e) => e.currency !== first.currency)) return null
  return { currency: first.currency, amount: expenses.reduce((s, e) => s + e.amount, 0) }
}
