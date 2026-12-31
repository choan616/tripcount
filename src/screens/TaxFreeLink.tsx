// 면세 확인 목록으로 가는 줄 — 지출 탭에는 면세 지출이 있으면 늘, 일정 탭 마지막 날에는 세관 확인이 남았을 때만 보인다 (F-31, D-154)
import { Link } from 'react-router-dom'
import type { Expense } from '../db/schema.ts'
import { taxFreeExpenses, uncheckedCount } from '../expense/taxFree.ts'
import { Icon } from '../ui/icons.tsx'

export function TaxFreeLink({ tripId, expenses, pendingOnly = false }: { tripId: string; expenses: readonly Expense[]; pendingOnly?: boolean }): React.JSX.Element | null {
  const total = taxFreeExpenses(expenses).length
  const left = uncheckedCount(expenses)
  if (total === 0 || (pendingOnly && left === 0)) return null
  return (
    <Link to={`/trips/${tripId}/expenses/tax-free`} className="notice tax-free-link">
      <Icon name="checklist" size={18} />
      <span className="tax-free-note num">{left === 0 ? `면세 ${total}건 세관 확인을 마쳤어요` : `가방 부치기 전에 면세 ${left}건 세관 확인`}</span>
      <Icon name="forward" size={18} />
    </Link>
  )
}
