// 가고 싶은 곳 모음 — 날짜 없이 모아 둔 장소 목록. 누르면 고치고, '일정에 넣기'로 고른 날 일정이 되며 모음에서 빠진다 (D-133)
import { Link, useSearchParams } from 'react-router-dom'
import { listPlaces } from '../db/places.ts'
import { heroArtClass } from '../trip/theme.ts'
import { Icon } from '../ui/icons.tsx'
import { FriendSay } from '../ui/Salad.tsx'
import { LoadError, Loading } from '../ui/Status.tsx'
import { useBack } from '../ui/useBack.ts'
import { useLoad } from '../ui/useLoad.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'
import { useTrip } from './TripShell.tsx'

export default function PlacesScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const [params] = useSearchParams()
  const [state] = useLoad((db) => listPlaces(db, trip.id), [trip.id])
  // 일정 화면에서 보던 날. 일정에 넣을 때 그날로 열고, 편집 화면에서 날짜를 바꿀 수 있다
  const date = params.get('date') ?? trip.startDate
  const keep = date === undefined ? '' : `?date=${date}`
  const back = useBack(`/trips/${trip.id}/schedule${date === undefined ? '' : `?day=${date}`}`)

  return (
    <div className="screen-fill">
      <PinnedHero className={`hero hero-entry ${heroArtClass(trip)}`.trim()}>
        <header className="hero-bar">
          <button type="button" className="icon-button" aria-label="뒤로" onClick={back}>
            <Icon name="back" />
          </button>
          <h1 className="screen-title">가고 싶은 곳</h1>
          <span className="icon-button-spacer" />
        </header>
      </PinnedHero>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}
        {state.status === 'ready' && state.data.length === 0 && (
          <FriendSay>
            <p className="empty-text">날짜를 아직 못 정한 곳을 모아 두세요. 나중에 '일정에 넣기'로 고른 날 일정이 돼요.</p>
          </FriendSay>
        )}
        {state.status === 'ready' && state.data.length > 0 && (
          <>
            <p className="field-hint">일정에 넣으면 이 목록에서는 빠져요.</p>
            <ul className="place-list">
              {state.data.map((p) => (
                <li key={p.id} className="place-row">
                  <Link to={`/trips/${trip.id}/schedule/places/${p.id}${keep}`} className="place-main" aria-label={`${p.title} 고치기`}>
                    <div className="row-title">{p.title}</div>
                    {p.place !== undefined && <div className="row-sub">{p.place}</div>}
                    {p.memo !== undefined && <div className="row-memo">{p.memo}</div>}
                  </Link>
                  {date !== undefined && (
                    <Link to={`/trips/${trip.id}/schedule/new?date=${date}&from=${p.id}`} className="route-chip place-add" aria-label={`${p.title} 일정에 넣기`}>
                      <Icon name="calendar" size={16} /> 일정에 넣기
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </main>

      <footer className="screen-footer">
        <Link to={`/trips/${trip.id}/schedule/places/new${keep}`} className="primary-button">
          장소 추가
        </Link>
      </footer>
    </div>
  )
}
