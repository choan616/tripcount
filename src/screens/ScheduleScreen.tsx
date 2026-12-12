// S3 일정 탭 — 날짜 칩, 그날 원화 합계, 일정 타임라인과 일정별 지출, 미배정 묶음, '지도에서 보기'와 '동선 열기'(구글 지도) (F-03·04·12·27)
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { listCategories } from '../db/categories.ts'
import { listExpenses } from '../db/expenses.ts'
import type { Category, CurrencyCode, Expense, ScheduleItem } from '../db/schema.ts'
import { listScheduleItems } from '../db/trips.ts'
import { isUnconfirmed, sameCurrencyTotal, sumSpending, type SpendingTotal } from '../expense/convert.ts'
import { formatMoney } from '../money.ts'
import { placeSearchUrl, routeStopCount, routeUrls } from '../maps.ts'
import { dayTabs, initialTabKey, itemsForTab, type DayTab } from '../schedule/days.ts'
import { daySpending } from '../schedule/spending.ts'
import { dayOfTrip, formatMonthDay, todayIso, weekdayKo } from '../trip/dates.ts'
import { Icon } from '../ui/icons.tsx'
import { LoadError, Loading } from '../ui/Status.tsx'
import { useLoad } from '../ui/useLoad.ts'
import { TripHeader, useTrip } from './TripShell.tsx'

function dayHeading(tab: DayTab, trip: Parameters<typeof dayOfTrip>[0]): { title: string; sub: string } {
  if (tab.key === 'prep') return { title: '준비 기간', sub: `${formatMonthDay(tab.dates[0]!)} – ${formatMonthDay(tab.dates.at(-1)!)}` }
  if (tab.key === 'outside') return { title: '기간 밖 일정', sub: '여행 날짜를 바꾸면서 기간 밖으로 밀려났어요' }
  const date = tab.dates[0]!
  const day = dayOfTrip(trip, date)
  return { title: `${formatMonthDay(date)} ${weekdayKo(date)}`, sub: day === null ? '' : `Day ${day}` }
}

function RouteLinks({ items }: { items: ScheduleItem[] }): React.JSX.Element | null {
  const urls = routeUrls(items)
  if (urls.length === 0) return null
  const count = routeStopCount(items)
  return (
    <div className="chip-row">
      {urls.map((url, i) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="route-chip">
          <Icon name="route" size={16} />
          {urls.length === 1 ? `동선 열기 · ${count}곳` : `동선 열기 ${i + 1}/${urls.length}`}
        </a>
      ))}
    </div>
  )
}

/** 원화가 정해진 합계와, 미확정분을 현지 통화별로. 미확정이 없으면 원화만 */
function totalText(total: SpendingTotal, home: CurrencyCode): string {
  const parts: string[] = []
  if (total.home > 0 || total.unconfirmedCount === 0) parts.push(formatMoney(total.home, home))
  for (const [currency, amount] of total.unconfirmed) parts.push(`${formatMoney(amount, currency)} 미확정`)
  return parts.join(' + ')
}

/** 일정 카드의 금액 — 한 통화면 그 통화로(시안 S3), 섞였으면 원화 합계로 */
function itemTotalText(expenses: readonly Expense[], home: CurrencyCode): string {
  const same = sameCurrencyTotal(expenses)
  return same !== null ? formatMoney(same.amount, same.currency) : totalText(sumSpending(expenses), home)
}

function expenseLabel(expense: Expense, categories: ReadonlyMap<string, Category>): string {
  return expense.merchant ?? expense.memo ?? categories.get(expense.categoryId)?.name ?? '지출'
}

function ExpenseRow({
  expense,
  categories,
  tripId,
  homeCurrency,
  showTime,
}: {
  expense: Expense
  categories: ReadonlyMap<string, Category>
  tripId: string
  homeCurrency: CurrencyCode
  showTime: boolean
}): React.JSX.Element {
  const color = categories.get(expense.categoryId)?.color ?? 'var(--cat-etc)'
  return (
    <li>
      <Link to={`/trips/${tripId}/expenses/${expense.id}`} className="expense-row">
        <span className="chip-dot" style={{ background: color }} aria-hidden="true" />
        <span className="expense-name">{expenseLabel(expense, categories)}</span>
        {isUnconfirmed(expense) && expense.currency !== homeCurrency && <span className="unconfirmed-tag">원화 미확정</span>}
        {showTime && <span className="expense-time num">{expense.spentAt.slice(11, 16)}</span>}
        <span className="expense-amount num">{formatMoney(expense.amount, expense.currency)}</span>
      </Link>
    </li>
  )
}

function ItemRow({
  item,
  showDate,
  tripId,
  expenses,
  categories,
  homeCurrency,
}: {
  item: ScheduleItem
  showDate: boolean
  tripId: string
  expenses: Expense[]
  categories: ReadonlyMap<string, Category>
  homeCurrency: CurrencyCode
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const mapUrl = placeSearchUrl(item)
  return (
    <li className="timeline-row">
      <div className="timeline-time num">
        {showDate && <div>{formatMonthDay(item.date)}</div>}
        <div>{item.startTime ?? ''}</div>
        <div>{item.endTime ?? ''}</div>
      </div>
      <div className="timeline-body">
        <div className="timeline-head">
          <Link to={`/trips/${tripId}/schedule/${item.id}`} className="timeline-main">
            <div className="row-title">{item.title}</div>
            {item.place !== undefined && <div className="row-sub">{item.place}</div>}
            {item.memo !== undefined && <div className="row-memo">{item.memo}</div>}
          </Link>
          {mapUrl !== null && (
            <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="icon-button" aria-label={`${item.title} 지도에서 보기`}>
              <Icon name="map" size={20} />
            </a>
          )}
        </div>
        {expenses.length > 0 && (
          <button type="button" className="spend-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <span>지출 {expenses.length}건</span>
            <span className="num spend-total">{itemTotalText(expenses, homeCurrency)}</span>
            <Icon name={open ? 'up' : 'down'} size={16} />
          </button>
        )}
        {open && (
          <ul className="expense-list nested">
            {expenses.map((e) => (
              <ExpenseRow key={e.id} expense={e} categories={categories} tripId={tripId} homeCurrency={homeCurrency} showTime={false} />
            ))}
          </ul>
        )}
      </div>
    </li>
  )
}

export default function ScheduleScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const [params, setParams] = useSearchParams()
  const [state] = useLoad(
    async (db) => ({
      items: await listScheduleItems(db, trip.id),
      expenses: await listExpenses(db, trip.id),
      categories: new Map((await listCategories(db)).map((c) => [c.id, c] as const)),
    }),
    [trip.id],
  )

  const items = state.status === 'ready' ? state.data.items : []
  const tabs = dayTabs(trip, items)
  const requested = params.get('day')
  const activeKey = tabs.some((t) => t.key === requested) ? requested : initialTabKey(tabs, todayIso())
  const active = tabs.find((t) => t.key === activeKey) ?? null
  const dayItems = active === null ? [] : itemsForTab(active, tabs, items)
  const heading = active === null ? null : dayHeading(active, trip)
  const spending = active === null || state.status !== 'ready' ? null : daySpending(active, tabs, dayItems, items, state.data.expenses)
  const categories = state.status === 'ready' ? state.data.categories : new Map<string, Category>()
  // 준비·여행일 칩에서 새 일정의 기본 날짜. 기간 밖 칩에서는 첫 여행일
  const newDate = active !== null && active.dates.length > 0 ? (active.key === 'prep' ? active.dates.at(-1)! : active.dates[0]!) : trip.startDate

  return (
    <>
      <div className="hero hero-schedule">
        <TripHeader trip={trip} />
        {tabs.length > 0 && (
          <div role="tablist" aria-label="날짜" className="day-tabs num">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={tab.key === activeKey}
                className="day-tab"
                onClick={() => setParams({ day: tab.key }, { replace: true })}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}

        {trip.startDate === undefined && (
          <div className="empty-block">
            <p className="empty-text">여행 날짜가 아직 없어요. 날짜를 정하면 날마다 일정을 넣을 수 있어요.</p>
            <Link to={`/trips/${trip.id}/edit`} className="text-button">
              날짜 정하기
            </Link>
          </div>
        )}

        {state.status === 'ready' && heading !== null && (
          <section aria-label={heading.title}>
            <div className="day-heading">
              <h2 className="day-title">
                {heading.title} {heading.sub !== '' && <span className="day-sub">{heading.sub}</span>}
              </h2>
              {spending !== null && spending.total.count > 0 && (
                <span className="day-total num" aria-label={`이날 지출 ${totalText(spending.total, trip.homeCurrency)}`}>
                  {totalText(spending.total, trip.homeCurrency)}
                </span>
              )}
            </div>
            <RouteLinks items={dayItems} />
            {dayItems.length === 0 ? (
              <p className="empty-text">이날 일정이 없어요.</p>
            ) : (
              <ul className="timeline">
                {dayItems.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    tripId={trip.id}
                    showDate={active!.dates.length !== 1}
                    expenses={spending?.byItem.get(item.id) ?? []}
                    categories={categories}
                    homeCurrency={trip.homeCurrency}
                  />
                ))}
              </ul>
            )}
            {spending !== null && spending.unassigned.length > 0 && (
              <div className="unassigned">
                <div className="unassigned-head">
                  <span>
                    미배정 <span className="sub">· 눌러서 일정을 고를 수 있어요</span>
                  </span>
                  <span className="num">{totalText(sumSpending(spending.unassigned), trip.homeCurrency)}</span>
                </div>
                <ul className="expense-list">
                  {spending.unassigned.map((e) => (
                    <ExpenseRow key={e.id} expense={e} categories={categories} tripId={trip.id} homeCurrency={trip.homeCurrency} showTime />
                  ))}
                </ul>
              </div>
            )}
            {newDate !== undefined && (
              <Link to={`/trips/${trip.id}/schedule/new?date=${newDate}`} className="text-button add-item">
                <Icon name="plus" size={18} /> 일정 추가
              </Link>
            )}
          </section>
        )}
      </main>
    </>
  )
}
