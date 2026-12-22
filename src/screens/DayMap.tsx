// S3 하루 지도 — 위치가 있는 일정을 그날 순서대로 번호 핀으로 찍고 직선으로 잇는 작은 지도 창. 켜고 끄는 토글 없이 위치 있는 일정이 있으면 늘 보인다 (v1-2, D-54·137)
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ScheduleItem } from '../db/schema.ts'
import type { MapFocus, MapStop } from '../map/route.ts'
import { LazyMapView } from '../map/LazyMapView.tsx'
import { reloadToLatest } from '../pwa/updates.ts'

export function DayMap({
  stops,
  missing,
  tripId,
  focus = null,
}: {
  /** 비어 있지 않은 핀 목록. 위치 있는 일정이 없는 날은 부르는 쪽이 지도를 그리지 않는다 */
  stops: readonly MapStop[]
  missing: readonly ScheduleItem[]
  tripId: string
  /** 목록에서 누른 일정의 핀 — 지도 카드를 화면에 들이고 그 핀으로 옮긴다(D-73) */
  focus?: MapFocus | null
}): React.JSX.Element {
  /** 지도를 못 그렸을 때 까닭. staleApp 이면 새 버전이 나와 앱을 새로 열어야 한다 */
  const [failed, setFailed] = useState<{ reason: string; staleApp: boolean } | null>(null)
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus !== null) card.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [focus?.seq])
  /** 평소엔 낮게, 누르면 크게 — 이번 실행 동안 날짜를 바꿔도 그대로 */
  const [big, setBig] = useState(false)
  return (
    <div className="day-map" ref={card}>
      {failed !== null ? (
        // 지도가 안 뜨면(오프라인·WebGL 없음) 핀 목록을 보이고, 다시 불러올 수 있게 한다
        <>
          <ol className="map-fallback-list">
            {stops.map((s) => (
              <li key={s.id}>
                <span className="map-pin num">{s.number}</span> {s.title}
              </li>
            ))}
          </ol>
          {failed.staleApp ? (
            <button type="button" className="text-button" onClick={() => void reloadToLatest()}>
              새 버전이 나왔어요. 앱 새로고침
            </button>
          ) : (
            <button type="button" className="text-button" onClick={() => setFailed(null)}>
              지도 다시 불러오기
            </button>
          )}
          <p className="map-reason">({failed.reason})</p>
        </>
      ) : (
        <div className={big ? 'day-map-box big' : 'day-map-box'}>
          <LazyMapView stops={stops} focus={focus} cooperative refit={big} label="이날 일정 지도" onFail={(reason, staleApp = false) => setFailed({ reason, staleApp })} />
          <button type="button" className="day-map-size" aria-pressed={big} onClick={() => setBig(!big)}>
            {big ? '작게 보기' : '크게 보기'}
          </button>
        </div>
      )}
      {missing.length > 0 && (
        <p className="day-map-missing">
          위치 없는 일정 {missing.length}곳:{' '}
          {missing.map((item, i) => (
            <span key={item.id}>
              {i > 0 && ', '}
              <Link to={`/trips/${tripId}/schedule/${item.id}`} className="notice-link">
                {item.title}
              </Link>
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
