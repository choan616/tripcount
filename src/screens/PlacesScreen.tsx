// 찜한 장소 — 자주 가는 곳(일정에 넣어도 남음)과 가고 싶은 곳(넣으면 빠짐) 두 묶음. 누르면 고치고, '일정에 넣기'로 고른 날 일정이 된다 (D-133·138)
import { Link, useSearchParams } from 'react-router-dom'
import { listPlaces } from '../db/places.ts'
import type { SavedPlace } from '../db/schema.ts'
import { splitPlaces } from '../schedule/savedPlace.ts'
import { heroArtClass } from '../trip/theme.ts'
import { Icon } from '../ui/icons.tsx'
import { FriendSay } from '../ui/Salad.tsx'
import { LoadError, Loading } from '../ui/Status.tsx'
import { useBack } from '../ui/useBack.ts'
import { useLoad } from '../ui/useLoad.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'
import { useTrip } from './TripShell.tsx'

function PlaceRows({ list, tripId, date, keep }: { list: readonly SavedPlace[]; tripId: string; date: string | undefined; keep: string }): React.JSX.Element {
  return (
    <ul className="saved-place-list">
      {list.map((p) => (
        <li key={p.id} className="saved-place-row">
          <Link to={`/trips/${tripId}/schedule/places/${p.id}${keep}`} className="saved-place-main" aria-label={`${p.title} 고치기`}>
            <div className="row-title">{p.title}</div>
            {p.place !== undefined && p.place !== p.title && <div className="row-sub">{p.place}</div>}
            {p.memo !== undefined && <div className="row-memo">{p.memo}</div>}
          </Link>
          {date !== undefined && (
            <Link to={`/trips/${tripId}/schedule/new?date=${date}&from=${p.id}`} className="saved-place-add" aria-label={`${p.title} 일정에 넣기`}>
              일정에 넣기
            </Link>
          )}
        </li>
      ))}
    </ul>
  )
}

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
          <h1 className="screen-title">찜한 장소</h1>
          <span className="icon-button-spacer" />
        </header>
      </PinnedHero>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}
        {state.status === 'ready' && state.data.length === 0 && (
          <FriendSay>
            <p className="empty-text">호텔처럼 자주 가는 곳, 날짜를 아직 못 정한 가고 싶은 곳을 모아 두세요. '일정에 넣기'로 고른 날 일정이 돼요.</p>
          </FriendSay>
        )}
        {state.status === 'ready' &&
          state.data.length > 0 &&
          (
            [
              ['자주 가는 곳', '일정에 넣어도 여기에 남아요.', splitPlaces(state.data).repeat],
              ['가고 싶은 곳', '일정에 넣으면 이 목록에서는 빠져요.', splitPlaces(state.data).wish],
            ] as const
          ).map(([label, hint, list]) =>
            list.length === 0 ? null : (
              <section key={label} className="saved-place-section">
                <h2 className="saved-place-head">{label}</h2>
                <p className="field-hint saved-place-hint">{hint}</p>
                <PlaceRows list={list} tripId={trip.id} date={date} keep={keep} />
              </section>
            ),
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
