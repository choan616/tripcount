// S4 위치 — '위치 찾기'(Nominatim, 없으면 바꾼 말로 다시)로 후보를 고르거나, 지도에서 찾거나 눌러 핀을 놓거나, 좌표를 붙여 넣거나, 지금 위치·이 여행에서 쓴 위치로 좌표를 정한다 (v1-2, D-54·56·80·125·126)
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { createPlaceSearch, type LatLng, type PlaceCandidate, type SearchBox } from '../map/nominatim.ts'
import { smartSearch } from '../map/queryVariants.ts'
import { currentPosition } from '../map/geolocate.ts'
import { LazyMapView } from '../map/LazyMapView.tsx'
import type { KnownPlace } from '../schedule/copy.ts'
import { formatMonthDay, weekdayKo } from '../trip/dates.ts'
import { Icon } from '../ui/icons.tsx'


/** 앱 하나에 검색기 하나 — 같은 검색어 담아 두기와 1초 띄우기가 화면을 다시 열어도 이어진다 */
const searchPlaces = createPlaceSearch()

type SearchState =
  | { status: 'idle' }
  | { status: 'searching'; query: string; retrying: string | null }
  | { status: 'done'; query: string; usedQuery: string; tried: string[]; results: PlaceCandidate[]; category?: string }
  | { status: 'failed'; message: string }

/** 근처 분류 찾기(D-126). Nominatim 은 bounded=1 이고 상자가 작을 때 '[cafe]' 같은 분류만으로 찾는다 */
const CATEGORIES: readonly { label: string; key: string }[] = [
  { label: '근처 카페', key: '[cafe]' },
  { label: '근처 식당', key: '[restaurant]' },
]
/** 구글 지도 단축 링크를 붙여 넣었을 때 (D-127) */
const SHORT_LINK_HELP = '짧은 공유 링크(maps.app.goo.gl)는 앱이 위치를 읽을 수 없어요. 그 링크를 사파리에서 한 번 열고, 주소창에 길게 바뀐 주소(google.com/maps/…)를 복사해 붙여 넣어 주세요.'

/** 이보다 멀리서 보면 상자가 너무 커 분류 찾기를 하지 않는다 */
const CATEGORY_MIN_ZOOM = 14
const CATEGORY_LIMIT = 10

function formatCoords(p: LatLng): string {
  return `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`
}

/** '이쿠타 신사'로 없어 'ikuta shrine'으로 찾았을 때·끝까지 없을 때 한 줄 */
function SearchNote({ state }: { state: Extract<SearchState, { status: 'done' }> }): React.JSX.Element | null {
  if (state.category !== undefined) {
    return state.results.length === 0 ? <p className="field-hint">지금 보이는 곳 근처에 지도에 올라온 {state.category}이 없어요. 지도를 옮겨 다시 눌러 보세요.</p> : null
  }
  if (state.results.length === 0) {
    const tried = state.tried.map((q) => `'${q}'`).join(' · ')
    return (
      <p className="field-hint">
        {tried}(으)로 찾은 곳이 없어요. 지도 데이터(OpenStreetMap)에 없는 가게일 수 있어요. 역·큰 건물 이름으로 찾아 근처를 눌러 찍거나, 구글 지도 긴 주소를 장소 칸에 붙여 넣거나, 다른 지도 앱에서 복사한 좌표(34.68, 135.18)를 넣어 주세요.
      </p>
    )
  }
  if (state.usedQuery !== state.query) return <p className="field-hint">'{state.query}'(으)로는 없어 '{state.usedQuery}'(으)로 찾았어요.</p>
  return null
}

function searchingLabel(state: SearchState, idle: string): string {
  if (state.status !== 'searching') return idle
  return state.retrying === null ? '찾는 중…' : '다른 이름으로 찾는 중…'
}

function MapPicker({
  initial,
  fallbackView,
  query,
  countries,
  near,
  onDone,
  onClose,
}: {
  initial: LatLng | null
  fallbackView: { center: [number, number]; zoom: number } | null
  /** 검색 칸에 처음 넣어 둘 말(장소 칸, 비었으면 일정 이름) */
  query: string
  countries: readonly string[]
  near: SearchBox | null
  onDone: (p: LatLng) => void
  onClose: () => void
}): React.JSX.Element {
  const [draft, setDraft] = useState<LatLng | null>(initial)
  const [text, setText] = useState(query)
  const [search, setSearch] = useState<SearchState>({ status: 'idle' })
  const [view, setView] = useState<{ box: SearchBox; zoom: number } | null>(null)
  const [locating, setLocating] = useState(false)
  /** 검색 결과·좌표·내 위치로 핀을 놓을 때마다 늘려 지도를 그 핀으로 옮긴다 */
  const [jump, setJump] = useState(0)

  function placePin(p: LatLng): void {
    setDraft({ lat: p.lat, lng: p.lng })
    setJump((n) => n + 1)
    setSearch({ status: 'idle' })
  }

  async function find(): Promise<void> {
    const q = text.trim()
    if (q === '') return
    setSearch({ status: 'searching', query: q, retrying: null })
    try {
      // 지금 보는 곳을 먼저(없으면 여행 둘레). viewbox 는 순서만 바꾼다
      const got = await smartSearch(searchPlaces, q, countries, view?.box ?? near, (next) => setSearch({ status: 'searching', query: q, retrying: next }))
      if (got.kind === 'coords') placePin(got.point)
      else if (got.kind === 'shortLink') setSearch({ status: 'failed', message: SHORT_LINK_HELP })
      else setSearch({ status: 'done', query: q, usedQuery: got.usedQuery, tried: got.tried, results: got.results })
    } catch (e) {
      setSearch({ status: 'failed', message: e instanceof Error ? e.message : String(e) })
    }
  }

  async function findNearby(label: string, key: string): Promise<void> {
    if (view === null || view.zoom < CATEGORY_MIN_ZOOM) {
      setSearch({ status: 'failed', message: '지도를 더 크게 보면(동네가 보일 만큼) 근처 가게를 찾을 수 있어요.' })
      return
    }
    setSearch({ status: 'searching', query: label, retrying: null })
    try {
      const results = await searchPlaces(key, countries, view.box, { bounded: true, limit: CATEGORY_LIMIT })
      setSearch({ status: 'done', query: label, usedQuery: label, tried: [label], results, category: label.replace('근처 ', '') })
    } catch (e) {
      setSearch({ status: 'failed', message: e instanceof Error ? e.message : String(e) })
    }
  }

  async function locate(): Promise<void> {
    setLocating(true)
    try {
      placePin(await currentPosition())
    } catch (e) {
      setSearch({ status: 'failed', message: e instanceof Error ? e.message : String(e) })
    } finally {
      setLocating(false)
    }
  }

  const busy = search.status === 'searching'
  // 화면 맨 위(body)에 그린다 — 일정 편집 form 안에 DOM 으로 들어가지 않게(D-129)
  return createPortal(
    <div className="map-picker" role="dialog" aria-modal="true" aria-label="지도에서 위치 고르기">
      <header className="map-picker-bar">
        <button type="button" className="icon-button" aria-label="닫기" onClick={onClose}>
          <Icon name="close" />
        </button>
        <h2 className="map-picker-title">지도에서 고르기</h2>
        <span className="icon-button-spacer" />
      </header>
      {/* form 을 쓰지 않는다: 일정 편집 화면 전체가 form 이라, 안에 form 을 두면 '찾기'·자판 검색 키가 바깥 저장까지 눌렀다(D-129).
          엔터는 직접 받아 기본 동작(바깥 form 제출)을 막는다 */}
      <div className="map-picker-search" role="search">
        <input
          type="search"
          enterKeyHint="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (!busy) void find()
          }}
          placeholder="장소 이름, 좌표, 구글 지도 주소"
          aria-label="지도에서 찾을 장소 이름, 좌표 또는 구글 지도 주소"
          maxLength={2000}
        />
        <button type="button" className="route-chip" onClick={() => void find()} disabled={text.trim() === '' || busy}>
          {busy && search.query === text.trim() ? searchingLabel(search, '찾기') : '찾기'}
        </button>
      </div>
      <div className="map-picker-chips chip-row">
        <button type="button" className="route-chip" onClick={() => void locate()} disabled={locating}>
          {locating ? '위치 받는 중…' : '내 위치'}
        </button>
        {CATEGORIES.map((c) => (
          <button key={c.key} type="button" className="route-chip" onClick={() => void findNearby(c.label, c.key)} disabled={busy}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="map-picker-stage">
        <LazyMapView
          pin={draft}
          onPick={setDraft}
          fallbackView={fallbackView}
          centerOnPin={jump}
          onViewChange={(box, zoom) => setView({ box, zoom })}
          label="위치를 고를 지도"
        />
        {(search.status === 'done' || search.status === 'failed') && (
          <div className="map-picker-results" aria-live="polite">
            {search.status === 'failed' ? (
              <p className="field-error" role="alert">
                {search.message}
              </p>
            ) : (
              <>
                <SearchNote state={search} />
                {search.results.length > 0 && (
                  <ul className="place-list">
                    {search.results.map((r) => (
                      <li key={`${r.lat},${r.lng}`}>
                        <button type="button" className="place-option" onClick={() => placePin(r)}>
                          <span className="row-title">{r.name}</span>
                          {r.address !== '' && <span className="row-sub">{r.address}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
            <div className="map-picker-results-foot">
              <span className="osm-credit">
                {search.status === 'done' && (
                  <>
                    검색:{' '}
                    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
                      © OpenStreetMap
                    </a>
                  </>
                )}
              </span>
              <button type="button" className="text-button" onClick={() => setSearch({ status: 'idle' })}>
                닫기
              </button>
            </div>
          </div>
        )}
      </div>
      <footer className="map-picker-footer">
        <p className="field-hint" aria-live="polite">
          {draft === null ? '찾거나 지도를 눌러 위치를 골라 주세요. 핀은 끌어서 옮길 수 있어요.' : `고른 위치 ${formatCoords(draft)}`}
        </p>
        <button type="button" className="primary-button" disabled={draft === null} onClick={() => draft !== null && onDone(draft)}>
          이 위치로
        </button>
      </footer>
    </div>,
    document.body,
  )
}

export function LocationField({
  query,
  countries,
  coords,
  onChange,
  fallbackView,
  known = [],
  onPickKnown,
  near = null,
}: {
  /** 찾을 말 — 장소 칸, 비었으면 일정 이름 */
  query: string
  countries: readonly string[]
  coords: LatLng | null
  onChange: (p: LatLng | null) => void
  fallbackView: { center: [number, number]; zoom: number } | null
  /** 이 여행의 다른 일정에서 쓴 위치(D-80). 비면 '쓴 위치 불러오기'를 숨긴다 */
  known?: readonly KnownPlace[]
  onPickKnown?: (p: KnownPlace) => void
  /** 이 여행에서 찍은 곳 둘레. 검색이 이 근처 결과를 먼저 보인다 */
  near?: SearchBox | null
}): React.JSX.Element {
  const [search, setSearch] = useState<SearchState>({ status: 'idle' })
  const [showKnown, setShowKnown] = useState(false)
  const [picking, setPicking] = useState(false)
  const [locating, setLocating] = useState(false)
  const trimmed = query.trim()

  async function find(): Promise<void> {
    if (trimmed === '') return
    setSearch({ status: 'searching', query: trimmed, retrying: null })
    try {
      const got = await smartSearch(searchPlaces, trimmed, countries, near, (next) => setSearch({ status: 'searching', query: trimmed, retrying: next }))
      if (got.kind === 'coords') choose(got.point)
      else if (got.kind === 'shortLink') setSearch({ status: 'failed', message: SHORT_LINK_HELP })
      else setSearch({ status: 'done', query: trimmed, usedQuery: got.usedQuery, tried: got.tried, results: got.results })
    } catch (e) {
      setSearch({ status: 'failed', message: e instanceof Error ? e.message : String(e) })
    }
  }

  async function locate(): Promise<void> {
    setLocating(true)
    try {
      choose(await currentPosition())
    } catch (e) {
      setSearch({ status: 'failed', message: e instanceof Error ? e.message : String(e) })
    } finally {
      setLocating(false)
    }
  }

  function choose(p: LatLng): void {
    onChange({ lat: p.lat, lng: p.lng })
    setSearch({ status: 'idle' })
  }

  return (
    <div className="location-field">
      <span className="field-label">위치 (선택)</span>
      {coords !== null ? (
        <div className="location-set">
          <Icon name="map" size={18} />
          <span className="location-text">
            지도에 표시돼요 <span className="num location-coords">{formatCoords(coords)}</span>
          </span>
        </div>
      ) : (
        <p className="field-hint">위치를 넣으면 일정 탭 지도에 번호 핀으로 보여요.</p>
      )}
      <div className="chip-row">
        {known.length > 0 && onPickKnown !== undefined && (
          <button type="button" className="route-chip" aria-expanded={showKnown} onClick={() => setShowKnown((v) => !v)}>
            쓴 위치 불러오기
          </button>
        )}
        <button type="button" className="route-chip" onClick={() => void find()} disabled={trimmed === '' || search.status === 'searching'}>
          {searchingLabel(search, '위치 찾기')}
        </button>
        <button type="button" className="route-chip" onClick={() => setPicking(true)}>
          {coords === null ? '지도에서 고르기' : '지도에서 고치기'}
        </button>
        <button type="button" className="route-chip" onClick={() => void locate()} disabled={locating}>
          {locating ? '위치 받는 중…' : '지금 위치'}
        </button>
        {coords !== null && (
          <button type="button" className="text-button" onClick={() => onChange(null)}>
            위치 지우기
          </button>
        )}
      </div>
      {trimmed === '' && coords === null && <p className="field-hint">장소나 일정 이름을 적으면 위치를 찾을 수 있어요. 장소 칸에 구글 지도 주소를 붙여 넣으면 위치와 이름이 바로 들어가요. 좌표(34.68, 135.18)를 붙여 넣고 '위치 찾기'를 눌러도 돼요.</p>}

      {showKnown && onPickKnown !== undefined && (
        <div className="place-results">
          <p className="field-hint">이 여행의 다른 일정에서 쓴 위치예요. 고르면 위치만 들어오고 이름·시간은 그대로예요.</p>
          <ul className="place-list">
            {known.map((k) => (
              <li key={`${k.coords.lat},${k.coords.lng}`}>
                <button
                  type="button"
                  className="place-option"
                  onClick={() => {
                    onPickKnown(k)
                    setShowKnown(false)
                    setSearch({ status: 'idle' })
                  }}
                >
                  <span className="row-title">{k.name}</span>
                  <span className="row-sub">
                    {formatMonthDay(k.date)} ({weekdayKo(k.date)}){k.title !== k.name ? ` · ${k.title}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {search.status === 'failed' && (
        <p className="field-error" role="alert">
          {search.message}
        </p>
      )}
      {search.status === 'done' && (
        <div className="place-results" aria-live="polite">
          <SearchNote state={search} />
          {search.results.length > 0 && (
            <ul className="place-list">
              {search.results.map((r) => (
                <li key={`${r.lat},${r.lng}`}>
                  <button type="button" className="place-option" onClick={() => choose(r)}>
                    <span className="row-title">{r.name}</span>
                    {r.address !== '' && <span className="row-sub">{r.address}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="osm-credit">
            검색:{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
              © OpenStreetMap
            </a>
          </p>
        </div>
      )}

      {picking && (
        <MapPicker
          initial={coords}
          fallbackView={fallbackView}
          query={trimmed}
          countries={countries}
          near={near}
          onClose={() => setPicking(false)}
          onDone={(p) => {
            choose(p)
            setPicking(false)
          }}
        />
      )}
    </div>
  )
}
