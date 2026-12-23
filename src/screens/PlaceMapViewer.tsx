// 찜한 장소 작은 지도를 누르면 여는 큰 지도(D-146) — 그 장소에 핀 하나, 손가락으로 움직이고 확대해 둘레를 본다. 고치기는 없다
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { LazyMapView } from '../map/LazyMapView.tsx'
import { reloadToLatest } from '../pwa/updates.ts'
import { Icon } from '../ui/icons.tsx'

export function PlaceMapViewer({ title, lat, lng, onClose }: { title: string; lat: number; lng: number; onClose: () => void }): React.JSX.Element {
  const [failed, setFailed] = useState<{ reason: string; staleApp: boolean } | null>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="map-picker" role="dialog" aria-modal="true" aria-label={`${title} 지도`}>
      <header className="map-picker-bar">
        <button type="button" className="icon-button" aria-label="닫기" onClick={onClose}>
          <Icon name="close" />
        </button>
        <h2 className="map-picker-title">{title}</h2>
        <span className="icon-button-spacer" />
      </header>
      <div className="map-picker-stage">
        {failed === null ? (
          <LazyMapView pin={{ lat, lng }} label={`${title} 지도`} onFail={(reason, staleApp = false) => setFailed({ reason, staleApp })} />
        ) : (
          <div className="place-map-failed">
            <p className="empty-text">지도를 불러오지 못했어요.</p>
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
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
