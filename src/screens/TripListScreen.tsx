// S1 여행 목록 — 진행 중(없으면 다가올) 여행을 위에 크게, 나머지를 계획 중·다가올·지난 여행으로 나눠 보여 준다 (F-02)
import { Link } from 'react-router-dom'
import type { Trip } from '../db/schema.ts'
import { countryName } from '../trip/countries.ts'
import { dayOfTrip, diffDays, formatTripRange, todayIso, tripLengthDays, tripStatus } from '../trip/dates.ts'
import { featuredTrip, groupTrips } from '../trip/order.ts'
import { formatMoney } from '../money.ts'
import { backupOverdue, lastBackupAt } from '../backup/backup.ts'
import { hasGoogleClientId } from '../backup/drive.ts'
import { JoinShareNotice } from './JoinShare.tsx'
import { Icon } from '../ui/icons.tsx'
import { LoadError, Loading } from '../ui/Status.tsx'
import { useLoad } from '../ui/useLoad.ts'

function companions(trip: Trip): string {
  return trip.travelers.length > 1 ? ` · 동행 ${trip.travelers.length}명` : ''
}

function FeaturedTrip({ trip, today }: { trip: Trip; today: string }): React.JSX.Element {
  const status = tripStatus(trip, today)
  const day = dayOfTrip(trip, today)
  const length = tripLengthDays(trip)
  const label =
    status === 'ongoing' ? `진행 중 · ${day}일째` : `출발까지 ${diffDays(today, trip.startDate!)}일`
  return (
    <Link to={`/trips/${trip.id}`} className="featured">
      <div className="featured-label">{label}</div>
      <div className="featured-name">{trip.name}</div>
      <div className="featured-meta num">
        {formatTripRange(trip)}
        {length !== null && ` · ${length}일`}
        {companions(trip)}
      </div>
      {trip.budget !== undefined && (
        <div className="featured-budget num">
          <span className="sub">예산</span> <b>{formatMoney(trip.budget, trip.homeCurrency)}</b>
        </div>
      )}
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

/** 백업한 지 7일이 넘었거나 한 번도 안 했으면 위에 알린다. iOS 가 오래 안 쓴 웹앱 저장소를 지울 수 있어서다 (D-46) */
function BackupReminder({ hasData }: { hasData: boolean }): React.JSX.Element | null {
  const [state] = useLoad(lastBackupAt, [])
  if (!hasGoogleClientId() || state.status !== 'ready' || !backupOverdue(state.data, hasData, new Date())) return null
  const text = state.data === null ? '아직 백업하지 않았어요.' : `마지막 백업이 ${diffDays(todayIso(new Date(state.data)), todayIso())}일 전이에요.`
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

export default function TripListScreen(): React.JSX.Element {
  const today = todayIso()
  const [state] = useLoad((db) => db.getAll('trips'), [])

  const groups = state.status === 'ready' ? groupTrips(state.data, today) : null
  const featured = groups === null ? null : featuredTrip(groups)
  // 위에 크게 보인 여행은 아래 목록에서 뺀다
  const rest = (list: Trip[]): Trip[] => list.filter((t) => t.id !== featured?.id)

  return (
    <div className="screen">
      <div className="hero hero-list">
        <header className="hero-bar">
          <h1 className="app-title">TripCount</h1>
          <Link to="/settings" className="icon-button" aria-label="설정">
            <Icon name="settings" />
          </Link>
        </header>
        {featured !== null && <FeaturedTrip trip={featured} today={today} />}
        {state.status === 'ready' && featured === null && (
          <p className="hero-empty">
            {state.data.length === 0 ? '첫 여행을 만들어 보세요.' : '다가오는 여행이 없어요.'}
          </p>
        )}
      </div>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}
        <JoinShareNotice />
        {state.status === 'ready' && <BackupReminder hasData={state.data.length > 0} />}
        {groups !== null && (
          <>
            <Section title="진행 중" trips={rest(groups.ongoing)} today={today} />
            <Section title="다가오는 여행" trips={rest(groups.upcoming)} today={today} />
            <Section title="계획 중" trips={groups.planning} today={today} />
            <Section title="지난 여행" trips={groups.past} today={today} />
          </>
        )}
      </main>

      <footer className="screen-footer">
        <Link to="/trips/new" className="primary-button">
          새 여행 만들기
        </Link>
      </footer>
    </div>
  )
}
