// S5 지출 목록 — 분류·일정·날짜로 묶어 묶음별 합계를 보이고, 확인 필요·원화 미확정 표시와 남은 예산을 단다 (F-10·12·13·22)
import { useSearchParams } from 'react-router-dom'
import { listCategories } from '../db/categories.ts'
import { listExpenses } from '../db/expenses.ts'
import { listScheduleItems } from '../db/trips.ts'
import { sumSpending } from '../expense/convert.ts'
import { GROUP_BY_LABEL, groupExpenses, type GroupBy } from '../expense/groups.ts'
import { formatMoney } from '../money.ts'
import { heroArtClass } from '../trip/theme.ts'
import { LoadError, Loading } from '../ui/Status.tsx'
import { useLoad } from '../ui/useLoad.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'
import { ExpenseRow, totalText } from './expenseParts.tsx'
import { TripHeader, useTrip } from './TripShell.tsx'
import { FriendSay } from '../ui/Salad.tsx'
import { TaxFreeLink } from './TaxFreeLink.tsx'

const GROUP_BYS: readonly GroupBy[] = ['category', 'schedule', 'date']

function isGroupBy(value: string | null): value is GroupBy {
  return value !== null && (GROUP_BYS as readonly string[]).includes(value)
}

export default function ExpenseListScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const [params, setParams] = useSearchParams()
  const requested = params.get('by')
  const by: GroupBy = isGroupBy(requested) ? requested : 'category'
  const [state] = useLoad(
    async (db) => ({
      expenses: await listExpenses(db, trip.id),
      categories: await listCategories(db),
      items: await listScheduleItems(db, trip.id),
    }),
    [trip.id],
  )

  const data = state.status === 'ready' ? state.data : null
  const categoryMap = new Map((data?.categories ?? []).map((c) => [c.id, c] as const))
  const groups = data === null ? [] : groupExpenses(data.expenses, by, data.categories, data.items)
  const total = data === null ? null : sumSpending(data.expenses)
  const reviewCount = data === null ? 0 : data.expenses.filter((e) => e.needsReview === true).length
  // 원화가 정해진 지출만 예산에서 뺀다. 미확정분이 있으면 남은 예산이 더 줄 수 있다고 적는다
  const remaining = trip.budget !== undefined && total !== null ? trip.budget - total.home : null

  return (
    <>
      <PinnedHero className={`hero hero-schedule hero-tab ${heroArtClass(trip)}`.trim()}>
        <TripHeader trip={trip} />
        {/* 지출이 없거나 읽는 중이어도 합계 줄 자리를 둬 머리 높이가 늘 같다 — 준비물 머리처럼 (D-106) */}
        {total === null ? (
          <div className="list-summary is-placeholder" aria-hidden="true">
            <div className="list-summary-total num">0</div>
            <div className="list-summary-sub">지출</div>
          </div>
        ) : (
          <div className="list-summary">
            <div className="list-summary-total num">{totalText(total, trip.homeCurrency)}</div>
            <div className="list-summary-sub num">
              {total.count === 0 ? '아직 지출이 없어요' : `지출 ${total.count}건`}
              {remaining !== null &&
                (remaining >= 0
                  ? ` · 예산 ${formatMoney(remaining, trip.homeCurrency)} 남음`
                  : ` · 예산 ${formatMoney(-remaining, trip.homeCurrency)} 넘음`)}
              {remaining !== null && total.unconfirmedCount > 0 && ' (미확정 빼고)'}
            </div>
          </div>
        )}
      </PinnedHero>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}

        {data !== null && data.expenses.length === 0 && (
          <div className="empty-block">
            <FriendSay>
              <p className="empty-text">아직 지출이 없어요. 아래 + 버튼으로 영수증을 찍거나 직접 넣어 보세요.</p>
            </FriendSay>
          </div>
        )}

        {data !== null && data.expenses.length > 0 && (
          <>
            <div className="segmented" role="radiogroup" aria-label="묶어 보기">
              {GROUP_BYS.map((g) => (
                <button key={g} type="button" role="radio" aria-checked={g === by} onClick={() => setParams({ by: g }, { replace: true })}>
                  {GROUP_BY_LABEL[g]}별
                </button>
              ))}
            </div>
            <TaxFreeLink tripId={trip.id} expenses={data.expenses} />
            {reviewCount > 0 && <div className="notice">영수증에서 읽은 지출 {reviewCount}건을 아직 확인하지 않았어요. 눌러서 금액과 날짜를 확인해 주세요.</div>}
            {groups.map((g) => (
              <section key={g.key} className="expense-group" aria-label={g.title}>
                <div className="day-heading">
                  <h2 className="day-title">
                    {g.color !== undefined && <span className="chip-dot" style={{ background: g.color }} aria-hidden="true" />} {g.title}
                    {g.date !== undefined && <span className="day-sub num"> {g.date.slice(5).replace('-', '.')}</span>}
                    <span className="day-sub num"> {g.expenses.length}건</span>
                  </h2>
                  <span className="day-total num">{totalText(g.total, trip.homeCurrency)}</span>
                </div>
                <ul className="expense-list">
                  {g.expenses.map((e) => (
                    <ExpenseRow key={e.id} expense={e} categories={categoryMap} tripId={trip.id} homeCurrency={trip.homeCurrency} showTime={by !== 'category'} />
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </main>
    </>
  )
}
