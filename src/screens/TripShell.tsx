// 여행 안 화면의 틀 — 여행을 읽어 하위 탭(일정·지출·결산)에 넘기고, 아래 탭 막대를 그린다
import { Link, NavLink, Outlet, useMatch, useOutletContext, useParams } from 'react-router-dom'
import type { Trip } from '../db/schema.ts'
import { formatTripRange } from '../trip/dates.ts'
import { Icon } from '../ui/icons.tsx'
import { LoadError, Loading } from '../ui/Status.tsx'
import { useLoad } from '../ui/useLoad.ts'

export interface TripContext {
  trip: Trip
}

export function useTrip(): TripContext {
  return useOutletContext<TripContext>()
}

/** 여행 안 화면 위쪽 막대 — 뒤로(여행 목록), 여행 이름·기간, 편집 */
export function TripHeader({ trip }: { trip: Trip }): React.JSX.Element {
  return (
    <header className="hero-bar">
      <Link to="/" className="icon-button" aria-label="여행 목록으로">
        <Icon name="back" />
      </Link>
      <div className="hero-bar-text">
        <h1 className="screen-title">{trip.name}</h1>
        <div className="screen-sub num">
          {formatTripRange(trip)}
          {trip.travelers.length > 1 && ` · 동행 ${trip.travelers.length}명`}
        </div>
      </div>
      <Link to={`/trips/${trip.id}/edit`} className="icon-button" aria-label="여행 편집">
        <Icon name="edit" />
      </Link>
    </header>
  )
}

export default function TripShell(): React.JSX.Element {
  const { tripId = '' } = useParams()
  const [state] = useLoad((db) => db.get('trips', tripId), [tripId])
  // 일정 편집(S4)은 저장 버튼이 아래에 있어 탭 막대를 숨긴다
  const editing = useMatch('/trips/:tripId/schedule/:itemId') !== null

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <LoadError error={state.error} />
  if (state.data === undefined) {
    return (
      <div className="screen-body">
        <p>여행을 찾지 못했어요. 지워졌을 수 있어요.</p>
        <Link to="/">여행 목록으로</Link>
      </div>
    )
  }

  const context: TripContext = { trip: state.data }
  return (
    <div className="screen">
      <Outlet context={context} />
      {!editing && (
      <nav className="tab-bar" aria-label="여행 탭">
        <NavLink to="schedule" className="tab">
          <Icon name="calendar" />
          일정
        </NavLink>
        <NavLink to="expenses" className="tab">
          <Icon name="list" />
          지출
        </NavLink>
        <NavLink to="summary" className="tab">
          <Icon name="chart" />
          결산
        </NavLink>
      </nav>
      )}
    </div>
  )
}
