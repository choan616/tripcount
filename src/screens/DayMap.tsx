// S3 하루 지도 — 위치가 있는 일정을 그날 순서대로 번호 핀으로 찍고 직선으로 잇는 접이식 카드 (v1-2, D-54)
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ScheduleItem } from '../db/schema.ts'
import type { MapFocus, MapStop } from '../map/route.ts'
import { LazyMapView } from '../map/LazyMapView.tsx'
import { reloadToLatest } from '../pwa/updates.ts'
import { Icon } from '../ui/icons.tsx'


/** 접힘 상태는 이 기기에만 둔다. 처음엔 펼친 채 시작한다(D-72) — 옛 키(tripcount.dayMapOpen)는 닫힘이 기본이던 때 값이라 읽지 않는다 */
export const OPEN_KEY = 'tripcount.dayMapOpen.v2'

/** 날짜를 바꿔도, 앱을 다시 열어도 그대로. 접은 적이 없으면 펼침 */
export function readDayMapOpen(storage: Pick<Storage, 'getItem'>): boolean {
  try {
    return storage.getItem(OPEN_KEY) !== '0'
  } catch {
    return true
  }
}

export function useDayMapOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(() => readDayMapOpen(localStorage))
  return [
    open,
    (next) => {
      setOpen(next)
      try {
        localStorage.setItem(OPEN_KEY, next ? '1' : '0')
      } catch {
        // 사파리 개인 정보 보호 모드 등 — 이번 실행 동안만 기억한다
      }
    },
  ]
}

export function DayMap({
  stops,
  missing,
  tripId,
  open,
  onToggle,
  focus = null,
  aside = null,
}: {
  stops: readonly MapStop[]
  missing: readonly ScheduleItem[]
  tripId: string
  open: boolean
  onToggle: (open: boolean) => void
  /** 목록에서 누른 일정의 핀 — 지도 카드를 화면에 들이고 그 핀으로 옮긴다(D-73) */
  focus?: MapFocus | null
  /** 지도 머리줄 오른쪽 — 구글 지도 '동선 열기'(D-78) */
  aside?: React.ReactNode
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
      <div className="day-map-head">
        <button
          type="button"
          className="day-map-toggle"
          aria-expanded={open}
          onClick={() => {
            setFailed(null) // 접었다 펴면 다시 불러 본다
            onToggle(!open)
          }}
        >
          <Icon name="map" size={18} />
          <span>지도{stops.length > 0 ? ` · ${stops.length}곳` : ''}</span>
          <Icon name={open ? 'up' : 'down'} size={16} />
        </button>
        {aside}
      </div>
      {open && (
        <>
          {stops.length === 0 ? (
            <p className="field-hint">위치가 있는 일정이 없어요. 일정을 눌러 '위치 찾기'로 넣으면 여기에 보여요.</p>
          ) : failed !== null ? (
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
        </>
      )}
    </div>
  )
}
