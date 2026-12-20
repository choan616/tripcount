// S1 여행 목록 — 진행 중·다가올 여행은 옆으로 넘기는 흰 카드(예산 진행·오늘 쓴 돈, F-13, D-94, 출발 전 D-day 플립 숫자판 D-98), 계획 중·지난 여행은 한 줄씩 나눠 보여 준다 (F-02, D-67)
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { listExpenses } from '../db/expenses.ts'
import type { Expense, Trip } from '../db/schema.ts'
import { sameCurrencyTotal, sumSpending } from '../expense/convert.ts'
import { budgetBarWidth, budgetProgress, expensesOn, percentText } from '../summary/summary.ts'
import { totalText } from './expenseParts.tsx'
import { countryName } from '../trip/countries.ts'
import { dayOfTrip, diffDays, formatTripRange, todayIso, tripLengthDays, tripStatus } from '../trip/dates.ts'
import { groupTrips, type TripGroups } from '../trip/order.ts'
import { formatMoney } from '../money.ts'
import { backupOverdue, lastBackupAt, lastProtectedAt } from '../backup/backup.ts'
import { hasGoogleClientId } from '../backup/drive.ts'
import { JoinShareNotice } from './JoinShare.tsx'
import { FlipCountdown } from '../ui/FlipCountdown.tsx'
import { Icon } from '../ui/icons.tsx'
import { LoadError, Loading } from '../ui/Status.tsx'
import { useLoad } from '../ui/useLoad.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'

function companions(trip: Trip): string {
  return trip.travelers.length > 1 ? ` · 동행 ${trip.travelers.length}명` : ''
}

/** 오늘 쓴 돈 — 지출 통화가 하나면 그 통화로(시안 S1 '¥8,420'), 섞이면 확정 원화 + 미확정 통화별(D-25 와 같게). 없으면 현지 통화 0 (D-58) */
export function todaySpendingText(trip: Trip, expenses: readonly Expense[], today: string): string {
  const todays = expensesOn(expenses, today)
  if (todays.length === 0) return formatMoney(0, trip.baseCurrency)
  const same = sameCurrencyTotal(todays)
  return same !== null ? formatMoney(same.amount, same.currency) : totalText(sumSpending(todays), trip.homeCurrency)
}

/** 대표 카드 아래쪽 돈 — 진행 중이면 오늘 쓴 돈, 예산이 있으면 잔액과 진행 막대 (F-13) */
function FeaturedMoney({ trip, today, expenses }: { trip: Trip; today: string; expenses: readonly Expense[] }): React.JSX.Element | null {
  const ongoing = tripStatus(trip, today) === 'ongoing'
  const progress = budgetProgress(trip, expenses)
  if (!ongoing && progress === null) return null
  const home = trip.homeCurrency
  const over = progress !== null && progress.remaining < 0
  const remaining =
    progress === null ? null : (
      <div className={over ? 'featured-remaining is-over' : 'featured-remaining'}>
        <span className="sub">{over ? '넘음' : '잔액'}</span> <b>{formatMoney(Math.abs(progress.remaining), home)}</b>
      </div>
    )
  const todayText = ongoing ? todaySpendingText(trip, expenses, today) : ''

  return (
    <div className="featured-money num">
      {ongoing ? (
        <>
          <div className="featured-today-label">오늘 쓴 돈</div>
          <div className="featured-money-row">
            <div className={todayText.length > 12 ? 'featured-today is-long' : 'featured-today'}>{todayText}</div>
            {remaining}
          </div>
        </>
      ) : (
        <div className="featured-money-row featured-budget">
          <div>
            <span className="sub">예산</span> <b>{formatMoney(progress!.budget, home)}</b>
          </div>
          {remaining}
        </div>
      )}
      {progress !== null && (
        <>
          <div className="budget-track" aria-hidden="true">
            <div className={over ? 'budget-fill is-over' : 'budget-fill'} style={{ width: `${budgetBarWidth(progress)}%` }} />
          </div>
          <div className="budget-caption">
            {ongoing ? `예산 ${formatMoney(progress.budget, home)}의 ` : '예산의 '}
            {percentText(progress.percent)} 사용{progress.unconfirmedCount > 0 && ' (미확정 빼고)'}
          </div>
        </>
      )}
    </div>
  )
}

export function FeaturedTrip({
  trip,
  today,
  expenses,
  active = true,
  settled = active,
}: {
  trip: Trip
  today: string
  expenses: readonly Expense[] | null
  /** 카드 줄에서 지금 보이는 카드. 아닌 카드는 조금 작고 옅게 */
  active?: boolean
  /** 넘김이 멈춘 뒤 자리 잡은 카드. D-day 세기는 이때 시작한다 (D-101) */
  settled?: boolean
}): React.JSX.Element {
  const status = tripStatus(trip, today)
  const day = dayOfTrip(trip, today)
  const length = tripLengthDays(trip)
  return (
    <Link to={`/trips/${trip.id}`} className={active ? 'featured' : 'featured is-dim'}>
      {status === 'ongoing' ? (
        <div className="featured-label">{`진행 중 · ${day}일째`}</div>
      ) : (
        <FlipCountdown days={diffDays(today, trip.startDate!)} flipKey={trip.id} run={settled} />
      )}
      <div className="featured-name">{trip.name}</div>
      <div className="featured-meta num">
        {formatTripRange(trip)}
        {length !== null && ` · ${length}일`}
        {companions(trip)}
      </div>
      {expenses !== null && <FeaturedMoney trip={trip} today={today} expenses={expenses} />}
    </Link>
  )
}

function TripRow({ trip, today }: { trip: Trip; today: string }): React.JSX.Element {
  const status = tripStatus(trip, today)
  return (
    <Link to={status === 'planning' ? `/trips/${trip.id}/edit` : `/trips/${trip.id}`} className="row-link">
      <div>
        <div className="row-title">{trip.name}</div>
        <div className="row-sub num">
          {trip.countries.map(countryName).join(', ')} · {formatTripRange(trip)}
          {companions(trip)}
        </div>
      </div>
      {status === 'planning' && <span className="row-action">날짜 정하기</span>}
    </Link>
  )
}

/** 백업한 지 7일이 넘었거나 한 번도 안 했으면 위에 알린다. iOS 가 오래 안 쓴 웹앱 저장소를 지울 수 있어서다 (D-46).
 *  공유 맞추기로 드라이브에 올라간 여행은 맞춘 시각도 백업으로 친다 (D-81) */
function BackupReminder({ hasData }: { hasData: boolean }): React.JSX.Element | null {
  const [state] = useLoad(async (db) => ({ protectedAt: await lastProtectedAt(db), backupAt: await lastBackupAt(db) }), [])
  if (!hasGoogleClientId() || state.status !== 'ready' || !backupOverdue(state.data.protectedAt, hasData, new Date())) return null
  const { backupAt } = state.data
  const text = backupAt === null ? '아직 백업하지 않았어요.' : `마지막 백업이 ${diffDays(todayIso(new Date(backupAt)), todayIso())}일 전이에요.`
  return (
    <div className="notice" role="status">
      <span className="notice-text">{text} 폰을 바꾸거나 기록이 지워져도 되살릴 수 있게 구글 드라이브에 백업해 두세요.</span>
      <Link to="/settings" className="notice-link">
        백업하기
      </Link>
    </div>
  )
}

function Section({ title, trips, today }: { title: string; trips: Trip[]; today: string }): React.JSX.Element | null {
  if (trips.length === 0) return null
  return (
    <section className="list-section">
      <h2 className="section-title">{title}</h2>
      {trips.map((trip) => (
        <TripRow key={trip.id} trip={trip} today={today} />
      ))}
    </section>
  )
}

/** 카드 줄 스크롤이 이만큼 조용하면 넘김이 멈춘 것으로 본다 */
const SETTLE_MS = 150

/** 진행 중·다가올 여행 카드 줄. 옆으로 밀어 넘기고 다음 카드가 살짝 보인다. 둘 이상이면 아래 점으로 몇 번째인지 보인다 (D-94) */
function TripCarousel({ trips, today, expenses }: { trips: Trip[]; today: string; expenses: ExpensesByTrip | null }): React.JSX.Element {
  const [active, setActive] = useState(0)
  // 넘김이 멈춘 카드. 손가락을 떼고 붙는 움직임까지 끝나 스크롤이 SETTLE_MS 동안 조용하면 정한다
  const [settled, setSettled] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const settleTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(settleTimer.current), [])
  const indexNow = (): number | null => {
    const box = ref.current
    const first = box?.firstElementChild as HTMLElement | null | undefined
    if (box == null || first == null) return null
    const step = first.offsetWidth + parseFloat(getComputedStyle(box).columnGap || '0')
    return Math.min(trips.length - 1, Math.max(0, Math.round(box.scrollLeft / step)))
  }
  const onScroll = (): void => {
    const i = indexNow()
    if (i !== null) setActive(i)
    window.clearTimeout(settleTimer.current)
    settleTimer.current = window.setTimeout(() => {
      const j = indexNow()
      if (j !== null) setSettled(j)
    }, SETTLE_MS)
  }
  const single = trips.length === 1
  return (
    <>
      <div ref={ref} className={single ? 'trip-carousel is-single' : 'trip-carousel'} onScroll={single ? undefined : onScroll}>
        {trips.map((trip, i) => (
          <FeaturedTrip key={trip.id} trip={trip} today={today} expenses={expenses === null ? null : (expenses[trip.id] ?? [])} active={i === active} settled={i === settled} />
        ))}
      </div>
      {!single && (
        <div className="carousel-dots" aria-hidden="true">
          {trips.map((trip, i) => (
            <span key={trip.id} className={i === active ? 'carousel-dot is-active' : 'carousel-dot'} />
          ))}
        </div>
      )}
    </>
  )
}

/** 여행 id → 그 여행 지출. 카드의 돈 줄에 쓴다 */
export type ExpensesByTrip = Readonly<Record<string, readonly Expense[]>>

/** 카드에 올릴 여행 — 진행 중 먼저, 그다음 다가올 여행 */
function cardTrips(groups: TripGroups): Trip[] {
  return [...groups.ongoing, ...groups.upcoming]
}

/** 여행 묶음 목록. 진행 중·다가올 여행은 위쪽 카드 줄로, 나머지는 묶음마다 한 줄씩.
 *  여행이 하나뿐이어도 '다가오는 여행' 제목 아래 카드로 보여 목록으로 읽힌다 (D-67, D-94) */
export function TripSections({ groups, today, expenses }: { groups: TripGroups; today: string; expenses: ExpensesByTrip | null }): React.JSX.Element {
  const cards = cardTrips(groups)
  const title =
    groups.ongoing.length > 0 && groups.upcoming.length > 0 ? '진행 중 · 다가오는 여행' : groups.ongoing.length > 0 ? '진행 중' : '다가오는 여행'
  return (
    <>
      {cards.length > 0 && (
        <section className="list-section">
          <h2 className="section-title">{title}</h2>
          <TripCarousel trips={cards} today={today} expenses={expenses} />
        </section>
      )}
      <Section title="계획 중" trips={groups.planning} today={today} />
      <Section title="지난 여행" trips={groups.past} today={today} />
    </>
  )
}

export default function TripListScreen(): React.JSX.Element {
  const today = todayIso()
  const [state] = useLoad((db) => db.getAll('trips'), [])

  const groups = state.status === 'ready' ? groupTrips(state.data, today) : null
  const ids = groups === null ? [] : cardTrips(groups).map((t) => t.id)
  // 카드에 오른 여행들의 지출만 읽는다. 못 읽으면 돈 줄 없이 보인다
  const [spent] = useLoad(
    async (db) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await listExpenses(db, id)] as const))) as ExpensesByTrip,
    [ids.join(',')],
  )

  return (
    <div className="screen">
      <PinnedHero className="hero hero-list">
        <header className="hero-bar">
          <h1 className="app-title">
            <img src={`${import.meta.env.BASE_URL}icons/wordmark-light.svg`} alt="TripSalad" width={97} height={24} />
          </h1>
          <Link to="/settings" className="icon-button" aria-label="설정">
            <Icon name="settings" />
          </Link>
        </header>
      </PinnedHero>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}
        <JoinShareNotice />
        {state.status === 'ready' && <BackupReminder hasData={state.data.length > 0} />}
        {state.status === 'ready' && state.data.length === 0 && <p className="list-empty">첫 여행을 만들어 보세요.</p>}
        {groups !== null && <TripSections groups={groups} today={today} expenses={spent.status === 'ready' ? spent.data : null} />}
      </main>

      <footer className="screen-footer">
        <Link to="/trips/new" className="primary-button">
          새 여행 만들기
        </Link>
      </footer>
    </div>
  )
}
