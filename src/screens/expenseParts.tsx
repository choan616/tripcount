// 지출 줄과 합계 표기 — S3 일정 탭과 S5 지출 목록이 같이 쓴다. 원화 미확정·확인 필요 표시를 단다 (F-10·12)
import { Link } from 'react-router-dom'
import type { Category, CurrencyCode, Expense } from '../db/schema.ts'
import { isUnconfirmed, type SpendingTotal } from '../expense/convert.ts'
import { formatMoney } from '../money.ts'

/** 원화가 정해진 합계와, 미확정분을 현지 통화별로. 미확정이 없으면 원화만 */
export function totalText(total: SpendingTotal, home: CurrencyCode): string {
  const parts: string[] = []
  if (total.home > 0 || total.unconfirmedCount === 0) parts.push(formatMoney(total.home, home))
  for (const [currency, amount] of total.unconfirmed) parts.push(`${formatMoney(amount, currency)} 미확정`)
  return parts.join(' + ')
}

export function expenseLabel(expense: Expense, categories: ReadonlyMap<string, Category>): string {
  return expense.merchant ?? expense.memo ?? categories.get(expense.categoryId)?.name ?? '지출'
}

export function ExpenseRow({
  expense,
  categories,
  tripId,
  homeCurrency,
  showTime,
  dragProps,
}: {
  expense: Expense
  categories: ReadonlyMap<string, Category>
  tripId: string
  homeCurrency: CurrencyCode
  showTime: boolean
  /** S3 미배정 줄을 길게 눌러 끌 때 붙인다 */
  dragProps?: React.HTMLAttributes<HTMLAnchorElement> & { 'data-dragging'?: boolean }
}): React.JSX.Element {
  const color = categories.get(expense.categoryId)?.color ?? 'var(--cat-etc)'
  return (
    <li>
      <Link to={`/trips/${tripId}/expenses/${expense.id}`} className="expense-row" {...dragProps}>
        <span className="chip-dot" style={{ background: color }} aria-hidden="true" />
        <span className="expense-name">{expenseLabel(expense, categories)}</span>
        {expense.taxFree !== undefined && <span className="unconfirmed-tag">면세</span>}
        {expense.needsReview === true && <span className="review-tag">확인 필요</span>}
        {isUnconfirmed(expense) && expense.currency !== homeCurrency && <span className="unconfirmed-tag">원화 미확정</span>}
        {showTime && <span className="expense-time num">{expense.spentAt.slice(11, 16)}</span>}
        <span className="expense-amount num">{formatMoney(expense.amount, expense.currency)}</span>
      </Link>
    </li>
  )
}
