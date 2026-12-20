// S4 위치 — '위치 찾기'(Nominatim 한 번 검색)로 후보를 고르거나, 지도에서 찾거나 눌러 핀을 놓거나, 이 여행에서 쓴 위치를 불러와 좌표를 정한다 (v1-2, D-54·56·80·125)
import { useState } from 'react'
import { createPlaceSearch, type LatLng, type PlaceCandidate, type SearchBox } from '../map/nominatim.ts'
import { LazyMapView } from '../map/LazyMapView.tsx'
import type { KnownPlace } from '../schedule/copy.ts'
import { formatMonthDay, weekdayKo } from '../trip/dates.ts'
import { Icon } from '../ui/icons.tsx'


/** 앱 하나에 검색기 하나 — 같은 검색어 담아 두기와 1초 띄우기가 화면을 다시 열어도 이어진다 */
const searchPlaces = createPlaceSearch()

type SearchState =
  | { status: 'idle' }
  | { status: 'searching'; query: string }
  | { status: 'done'; query: string; results: PlaceCandidate[] }
  | { status: 'failed'; message: string }

function formatCoords(p: LatLng): string {
  return `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`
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
  /** 검색 결과를 고를 때마다 늘려 지도를 그 핀으로 옮긴다 */
  const [jump, setJump] = useState(0)

  async function find(): Promise<void> {
    const q = text.trim()
    if (q === '') return
    setSearch({ status: 'searching', query: q })
    try {
      setSearch({ status: 'done', query: q, results: await searchPlaces(q, countries, near) })
    } catch (e) {
      setSearch({ status: 'failed', message: e instanceof Error ? e.message : String(e) })
    }
  }

  return (
    <div className="map-picker" role="dialog" aria-modal="true" aria-label="지도에서 위치 고르기">
      <header className="map-picker-bar">
        <button type="button" className="icon-button" aria-label="닫기" onClick={onClose}>
          <Icon name="close" />
        </button>
        <h2 className="map-picker-title">지도에서 고르기</h2>
        <span className="icon-button-spacer" />
      </header>
      <form
        className="map-picker-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          void find()
        }}
      >
        <input
          type="search"
          enterKeyHint="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="장소 이름(현지어·영어도 돼요)"
          aria-label="지도에서 찾을 장소"
          maxLength={100}
        />
        <button type="submit" className="route-chip" disabled={text.trim() === '' || search.status === 'searching'}>
          {search.status === 'searching' ? '찾는 중…' : '찾기'}
        </button>
      </form>
      <div className="map-picker-stage">
        <LazyMapView pin={draft} onPick={setDraft} fallbackView={fallbackView} centerOnPin={jump} label="위치를 고를 지도" />
        {(search.status === 'done' || search.status === 'failed') && (
          <div className="map-picker-results" aria-live="polite">
            {search.status === 'failed' ? (
              <p className="field-error" role="alert">
                위치를 찾지 못했어요. {search.message}
              </p>
            ) : search.results.length === 0 ? (
              <p className="field-hint">'{search.query}'(으)로 찾은 곳이 없어요. 현지어·영어로 찾거나 지도를 눌러 골라 주세요.</p>
            ) : (
              <ul className="place-list">
                {search.results.map((r) => (
                  <li key={`${r.lat},${r.lng}`}>
                    <button
                      type="button"
                      className="place-option"
                      onClick={() => {
                        setDraft({ lat: r.lat, lng: r.lng })
                        setJump((n) => n + 1)
                        setSearch({ status: 'idle' })
                      }}
                    >
                      <span className="row-title">{r.name}</span>
                      {r.address !== '' && <span className="row-sub">{r.address}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="map-picker-results-foot">
              <span className="osm-credit">
                검색:{' '}
                <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
                  © OpenStreetMap
                </a>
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
    </div>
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
  const trimmed = query.trim()

  async function find(): Promise<void> {
    if (trimmed === '') return
    setSearch({ status: 'searching', query: trimmed })
    try {
      setSearch({ status: 'done', query: trimmed, results: await searchPlaces(trimmed, countries, near) })
    } catch (e) {
      setSearch({ status: 'failed', message: e instanceof Error ? e.message : String(e) })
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
          {search.status === 'searching' ? '찾는 중…' : '위치 찾기'}
        </button>
        <button type="button" className="route-chip" onClick={() => setPicking(true)}>
          {coords === null ? '지도에서 고르기' : '지도에서 고치기'}
        </button>
        {coords !== null && (
          <button type="button" className="text-button" onClick={() => onChange(null)}>
            위치 지우기
          </button>
        )}
      </div>
      {trimmed === '' && coords === null && <p className="field-hint">장소나 일정 이름을 적으면 위치를 찾을 수 있어요.</p>}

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
          위치를 찾지 못했어요. {search.message}
        </p>
      )}
      {search.status === 'done' && (
        <div className="place-results" aria-live="polite">
          {search.results.length === 0 ? (
            <p className="field-hint">'{search.query}'(으)로 찾은 곳이 없어요. 다른 이름(현지어·영어)으로 찾거나 지도에서 골라 주세요.</p>
          ) : (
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
