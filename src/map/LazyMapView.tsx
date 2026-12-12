// 지도 컴포넌트를 처음 쓸 때 받는 lazy 래퍼 — 받기에 실패해도(오프라인 등) 화면이 깨지지 않게 실패 표시로 바꾼다 (v1-2)
import { lazy, useEffect } from 'react'
import type { MapViewProps } from './MapView.tsx'

function MapUnavailable({ onFail }: MapViewProps): React.JSX.Element {
  useEffect(() => onFail?.(), [onFail])
  return <p className="map-status">지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>
}

export const LazyMapView = lazy(() =>
  import('./MapView.tsx').then(
    (m) => ({ default: m.MapView }),
    () => ({ default: MapUnavailable }),
  ),
)
