// 찜한 장소 — 머리 아래 칩으로 '가고 싶은 곳'(자주 가는 곳 + 아직 안 넣은 곳)과 '일정에 넣은 곳'(장소·위치 있는 일정, 같은 곳은 한 줄 D-147)을 나눠 본다(D-142).
// 가고 싶은 곳은 '일정 +'로 고른 날 일정이 되고, 일정에 넣은 곳은 '일정 −'로 일정에서 빼면(지우고 5초 되돌리기) 가고 싶은 곳으로 간다. 줄을 누르면 장소(넣은 곳은 일정)를 고치고, 줄 앞 작은 지도를 누르면 큰 지도로 본다(D-144·146).
// 일정 편집 위치 칸에서 오면(?pick=1) '고르기'로 장소를 골라 적던 일정으로 돌아간다 (D-133·138)
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { openTripCountDB } from '../db/index.ts'
import { listPlaces } from '../db/places.ts'
import { listScheduleItems, undoUnschedule, unscheduleItem } from '../db/trips.ts'
import type { SavedPlace, ScheduleItem } from '../db/schema.ts'
import { itemToWishPlace, placeLists, scheduledCoords, scheduledTitle, type ScheduledPlace } from '../schedule/savedPlace.ts'
import { setPendingPick } from '../schedule/pickReturn.ts'
import { PlaceThumb } from '../map/PlaceThumb.tsx'
import { hasCoords } from '../map/route.ts'
import { formatMonthDay, nowLocal, weekdayKo } from '../trip/dates.ts'
import { heroArtClass } from '../trip/theme.ts'
import { Icon } from '../ui/icons.tsx'
import { FriendSay } from '../ui/Salad.tsx'
import { LoadError, Loading } from '../ui/Status.tsx'
import { showToast } from '../ui/toast.ts'
import { useBack } from '../ui/useBack.ts'
import { useLoad } from '../ui/useLoad.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'
import { PlaceMapViewer } from './PlaceMapViewer.tsx'
import { useTrip } from './TripShell.tsx'

type ListKey = 'want' | 'scheduled'
/** 큰 지도로 볼 곳 (D-146) */
type MapTarget = { title: string; lat: number; lng: number }

function WantRows({
  list,
  tripId,
  date,
  keep,
  onPick,
  onMap,
}: {
  list: readonly SavedPlace[]
  tripId: string
  date: string | undefined
  keep: string
  /** 작은 지도를 누르면 큰 지도를 연다 (D-146) */
  onMap: (m: MapTarget) => void
  /** 일정 편집에서 고르러 왔으면 '일정 +' 대신 '고르기' */
  onPick: ((p: SavedPlace) => void) | undefined
}): React.JSX.Element {
  return (
    <ul className="saved-place-list">
      {list.map((p) => (
        <li key={p.id} className="saved-place-row">
          <PlaceThumb lat={p.lat} lng={p.lng} label={p.title} onOpen={hasCoords(p) ? () => onMap({ title: p.title, lat: p.lat!, lng: p.lng! }) : undefined} />
          <Link to={`/trips/${tripId}/schedule/places/${p.id}${keep}`} className="saved-place-main" aria-label={`${p.title} 고치기`}>
            <div className="saved-place-text">
              <div className="row-title">
                {p.title}
                {p.repeat === true && <span className="saved-place-tag">자주 가는 곳</span>}
              </div>
              {p.place !== undefined && p.place !== p.title && <div className="row-sub">{p.place}</div>}
              {p.memo !== undefined && <div className="row-memo">{p.memo}</div>}
            </div>
          </Link>
          {onPick !== undefined ? (
            <button type="button" className="saved-place-add" onClick={() => onPick(p)} aria-label={`${p.title} 고르기`}>
              고르기
            </button>
          ) : date !== undefined && (
            <Link to={`/trips/${tripId}/schedule/new?date=${date}&from=${p.id}`} className="saved-place-add" aria-label={`${p.title} 일정에 넣기`}>
              일정 +
            </Link>
          )}
        </li>
      ))}
    </ul>
  )
}

/** '01.21 수 · 18:00' */
function when(item: ScheduleItem): string {
  const day = `${formatMonthDay(item.date)} ${weekdayKo(item.date)}`
  return item.startTime === undefined ? day : `${day} · ${item.startTime}`
}

/** 일정 한 개의 아래 줄 — 날짜·시간, 일정 이름이 줄 이름과 다르면 이름도 */
function visitText(item: ScheduleItem, title: string): string {
  return item.title !== title ? `${when(item)} · ${item.title}` : when(item)
}

function ScheduledRows({
  list,
  tripId,
  onPick,
  onRemove,
  onMap,
}: {
  list: readonly ScheduledPlace[]
  tripId: string
  onMap: (m: MapTarget) => void
  onPick: ((p: SavedPlace) => void) | undefined
  onRemove: (s: ScheduledPlace) => void
}): React.JSX.Element {
  // 펼친 묶음(첫 일정 id). 처음엔 모두 접혀 있다 (D-148)
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const toggle = (id: string): void =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <ul className="saved-place-list">
      {list.map((s) => {
        const title = scheduledTitle(s)
        const at = scheduledCoords(s)
        const [first] = s.items
        return (
          <li key={first.id} className="saved-place-row">
            <PlaceThumb lat={at?.lat} lng={at?.lng} label={title} onOpen={at === null ? undefined : () => onMap({ title, ...at })} />
            {s.items.length === 1 ? (
              <Link to={`/trips/${tripId}/schedule/${first.id}`} className="saved-place-main" aria-label={`${first.title} 일정 고치기`}>
                <div className="saved-place-text">
                  <div className="row-title">{title}</div>
                  <div className="row-sub num">{visitText(first, title)}</div>
                </div>
              </Link>
            ) : (
              // 같은 곳의 일정이 여럿이면 이름 옆 '일정 N개'를 눌러 일정마다 아래 줄을 펼치고, 그 줄을 누르면 그 일정을 고친다 (D-147·148)
              <div className="saved-place-main">
                <div className="saved-place-text">
                  <div className="row-title">
                    {title}
                    <button
                      type="button"
                      className="saved-place-count num"
                      aria-expanded={open.has(first.id)}
                      onClick={() => toggle(first.id)}
                    >
                      일정 {s.items.length}개
                      <Icon name={open.has(first.id) ? 'up' : 'down'} size={14} />
                    </button>
                  </div>
                  {open.has(first.id) &&
                    s.items.map((item) => (
                      <Link key={item.id} to={`/trips/${tripId}/schedule/${item.id}`} className="row-sub num saved-place-visit" aria-label={`${item.title} 일정 고치기`}>
                        {visitText(item, title)}
                      </Link>
                    ))}
                </div>
              </div>
            )}
            {/* 고르는 페이지에서는 찜한 장소에서 넣은 줄만 고를 수 있다. 직접 적은 일정은 고를 장소가 없다 */}
            {onPick !== undefined ? (
              s.place !== null && (
                <button type="button" className="saved-place-add" onClick={() => onPick(s.place!)} aria-label={`${title} 고르기`}>
                  고르기
                </button>
              )
            ) : (
              <button type="button" className="saved-place-add" onClick={() => onRemove(s)} aria-label={`${title} 일정에서 빼기`}>
                일정 −
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export default function PlacesScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const [params, setParams] = useSearchParams()
  const [state, reload] = useLoad(async (db) => placeLists(await listPlaces(db, trip.id), await listScheduleItems(db, trip.id)), [trip.id])
  // 일정 화면에서 보던 날. 일정에 넣을 때 그날로 열고, 편집 화면에서 날짜를 바꿀 수 있다
  const date = params.get('date') ?? trip.startDate
  // 일정 편집 위치 칸에서 왔다(D-138). 고르면 적던 일정으로 돌아가 장소를 채운다
  const picking = params.get('pick') === '1'
  const list: ListKey = params.get('list') === 'scheduled' ? 'scheduled' : 'want'
  const keep = `?${new URLSearchParams({ ...(date === undefined ? {} : { date }), ...(picking ? { pick: '1' } : {}) }).toString()}`.replace(/\?$/, '')
  const navigate = useNavigate()
  const pick = (p: SavedPlace): void => {
    setPendingPick(p.id)
    // 일정 편집에서 왔으니 그 기록으로 돌아간다. 주소로 바로 들어왔으면 새 일정 화면으로
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) void navigate(-1)
    else void navigate(`/trips/${trip.id}/schedule/new${date === undefined ? '' : `?date=${date}`}`, { replace: true })
  }
  const back = useBack(`/trips/${trip.id}/schedule${date === undefined ? '' : `?day=${date}`}`)
  const showList = (key: ListKey): void => {
    const next = new URLSearchParams(params)
    if (key === 'scheduled') next.set('list', 'scheduled')
    else next.delete('list')
    setParams(next, { replace: true })
  }
  // 일정 − : 그 곳의 일정을 모두 지워 가고 싶은 곳으로 돌린다(같은 곳 묶음 D-147). 찜한 장소와 이어지지 않은 곳은 첫 일정으로 장소를 가고 싶은 곳에 새로 더한다.
  // 확인 창 대신 알림의 '되돌리기'로 그 일정들과 붙어 있던 지출을 살리고 더한 장소를 지운다 (D-119 와 같음)
  const [removeError, setRemoveError] = useState<string | null>(null)
  const remove = (s: ScheduledPlace): void => {
    setRemoveError(null)
    openTripCountDB()
      .then(async (db) => {
        const wish = s.place === null ? itemToWishPlace(s.items[0], { id: crypto.randomUUID(), tripId: trip.id, createdAt: nowLocal() }) : undefined
        const detached: string[][] = []
        for (const [i, item] of s.items.entries()) detached.push(await unscheduleItem(db, item, i === 0 ? wish : undefined))
        reload()
        const count = s.items.length > 1 ? ` ${s.items.length}개` : ''
        showToast(`'${scheduledTitle(s)}' 일정${count}을 뺐어요`, {
          label: '되돌리기',
          run: () => {
            openTripCountDB()
              .then(async (fresh) => {
                for (const [i, item] of s.items.entries()) await undoUnschedule(fresh, item, detached[i] ?? [], i === 0 ? wish?.id : undefined)
              })
              .then(reload)
              .catch((e: unknown) => setRemoveError(`되돌리지 못했어요. ${e instanceof Error ? e.message : String(e)}`))
          },
        })
      })
      .catch((e: unknown) => setRemoveError(`일정에서 빼지 못했어요. ${e instanceof Error ? e.message : String(e)}`))
  }
  const [mapOf, setMapOf] = useState<MapTarget | null>(null)
  const counts = state.status === 'ready' ? { want: state.data.want.length, scheduled: state.data.scheduled.length } : null

  return (
    <div className="screen-fill">
      {/* 여행 안 네 탭처럼 머리 높이를 고정하고(D-116), 아래쪽에 목록 칩을 붙인다 (D-142) */}
      <PinnedHero className={`hero hero-schedule hero-tab ${heroArtClass(trip)}`.trim()}>
        <header className="hero-bar">
          <button type="button" className="icon-button" aria-label="뒤로" onClick={back}>
            <Icon name="back" />
          </button>
          <h1 className="screen-title">{picking ? '찜한 장소에서 고르기' : '찜한 장소'}</h1>
          <span className="icon-button-spacer" />
        </header>
        <div role="tablist" aria-label="목록" className="day-tabs">
          {(
            [
              ['want', '가고 싶은 곳'],
              ['scheduled', '일정에 넣은 곳'],
            ] as const
          ).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={key === list} className="day-tab" onClick={() => showList(key)}>
              {label}
              {counts !== null && counts[key] > 0 && <span className="num"> {counts[key]}</span>}
            </button>
          ))}
        </div>
      </PinnedHero>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}
        {removeError !== null && (
          <p className="field-error" role="alert">
            {removeError}
          </p>
        )}
        {state.status === 'ready' && list === 'want' && state.data.want.length === 0 && (
          <FriendSay>
            <p className="empty-text">호텔처럼 자주 가는 곳, 날짜를 아직 못 정한 가고 싶은 곳을 모아 두세요. '일정 +'로 고른 날 일정이 돼요.</p>
          </FriendSay>
        )}
        {state.status === 'ready' && list === 'want' && state.data.want.length > 0 && (
          <WantRows list={state.data.want} tripId={trip.id} date={date} keep={keep} onPick={picking ? pick : undefined} onMap={setMapOf} />
        )}
        {state.status === 'ready' && list === 'scheduled' && state.data.scheduled.length === 0 && (
          <FriendSay>
            <p className="empty-text">장소나 위치가 있는 일정이 여기 모여요. '일정 −'로 빼면 가고 싶은 곳으로 옮겨요.</p>
          </FriendSay>
        )}
        {state.status === 'ready' && list === 'scheduled' && state.data.scheduled.length > 0 && (
          <ScheduledRows list={state.data.scheduled} tripId={trip.id} onPick={picking ? pick : undefined} onRemove={remove} onMap={setMapOf} />
        )}
        {/* 작은 지도는 OpenFreeMap 타일을 그린 그림이라 출처를 적는다 (D-144) */}
        {state.status === 'ready' && (list === 'want' ? state.data.want.some(hasCoords) : state.data.scheduled.some((s) => scheduledCoords(s) !== null)) && (
          <p className="place-thumb-credit">
            지도 © <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> ©{' '}
            <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> ©{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>
          </p>
        )}
      </main>

      {mapOf !== null && <PlaceMapViewer title={mapOf.title} lat={mapOf.lat} lng={mapOf.lng} onClose={() => setMapOf(null)} />}

      <footer className="screen-footer">
        <Link to={`/trips/${trip.id}/schedule/places/new${keep}`} className="primary-button">
          장소 추가
        </Link>
      </footer>
    </div>
  )
}
