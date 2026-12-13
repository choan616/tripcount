// 지도 컴포넌트를 처음 쓸 때 받는 래퍼 — 받기에 실패해도(오프라인 등) 화면이 깨지지 않게 실패로 알리고, 다음에 열 때 다시 받는다 (v1-2)
import { useEffect, useState } from 'react'
import { CURRENT, fetchDeployedBuild, isOutdated } from '../pwa/version.ts'
import type { MapViewProps } from './MapView.tsx'

type MapViewComponent = (props: MapViewProps) => React.JSX.Element

/** 받은 컴포넌트는 담아 두고, 실패는 담지 않는다 — React.lazy 는 한 번 실패하면 앱을 다시 열 때까지 그 실패를 돌려준다 */
let loaded: MapViewComponent | null = null

export function LazyMapView(props: MapViewProps): React.JSX.Element {
  const [View, setView] = useState<MapViewComponent | null>(() => loaded)
  const [failed, setFailed] = useState(false)
  const { onFail } = props

  useEffect(() => {
    if (View !== null) return
    let cancelled = false
    import('./MapView.tsx').then(
      (m) => {
        loaded = m.MapView
        if (!cancelled) setView(() => m.MapView)
      },
      (e: unknown) => {
        if (cancelled) return
        setFailed(true)
        const why = `지도 코드: ${e instanceof Error ? e.message : String(e)}`
        // 새 버전이 배포되면 옛 화면이 찾는 지도 코드 파일이 서버와 캐시에서 사라진다. 그때는 앱을 새로 열어야 뜬다
        void fetchDeployedBuild(import.meta.env.BASE_URL).then((deployed) => {
          if (!cancelled) onFail?.(why, isOutdated(CURRENT, deployed))
        })
      },
    )
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만 받는다
  }, [])

  if (View !== null) return <View {...props} />
  return <p className="map-status">{failed ? '지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.' : '지도를 불러오는 중…'}</p>
}
