// MapLibre + OpenFreeMap 지도 하나 — 번호 핀과 순서대로 잇는 직선, 또는 눌러서 옮기는 핀 하나 (v1-2, D-54)
import { useEffect, useRef, useState } from 'react'
import type { Feature, LineString } from 'geojson'
import type { GeoJSONSource, Map as MlMap, Marker } from 'maplibre-gl'
import type { LatLng } from './nominatim.ts'
import { boundsOf, type MapStop } from './route.ts'

/** 공식 빠른 시작(openfreemap.org/quick_start, 2026-12 확인)의 스타일. 키·가입 없음. 출처 표기는 스타일이 지도 구석에 넣는다 */
export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'

type MapLib = typeof import('maplibre-gl')
let loading: Promise<MapLib> | null = null

/** 지도 라이브러리는 처음 지도를 열 때만 받는다 — 앱 시작 묶음에 넣지 않는다 */
function loadMapLib(): Promise<MapLib> {
  // 워커 주소는 공식 빠른 시작대로 Vite 의 ?worker&url 로 넘긴다 — 라이브러리 기본값(import.meta.url 옆 파일)은 묶은 뒤 경로가 맞지 않는다
  loading ??= Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'), import('maplibre-gl/dist/maplibre-gl.css')])
    .then(([lib, worker]) => {
      lib.setWorkerUrl(worker.default)
      return lib
    })
    .catch((e: unknown) => {
      loading = null // 오프라인에서 실패했으면 다음에 다시 받아 본다
      throw e
    })
  return loading
}

const LINE_SOURCE = 'tripcount-route'

function pinElement(label: string, kind: 'stop' | 'pick'): HTMLElement {
  const el = document.createElement('div')
  if (kind === 'stop') {
    el.className = 'map-pin num'
    el.textContent = label
  } else {
    // MapLibre 가 마커 요소의 transform 을 덮어쓰므로 물방울 모양(회전)은 안쪽 요소에 준다
    el.className = 'map-pin-pick'
    el.appendChild(document.createElement('span')).className = 'map-pin-drop'
  }
  return el
}

function lineData(stops: readonly MapStop[]): Feature<LineString> {
  return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: stops.map((s) => [s.lng, s.lat]) } }
}

function placesKey(stops: readonly MapStop[]): string {
  return stops
    .map((s) => `${s.lat},${s.lng}`)
    .sort()
    .join('|')
}

export interface MapViewProps {
  /** 번호 핀으로 찍고 이 순서대로 직선으로 잇는다 */
  stops?: readonly MapStop[]
  /** 고르는 핀 하나. onPick 이 있으면 지도를 누르거나 핀을 끌어 옮긴다 */
  pin?: LatLng | null
  onPick?: (p: LatLng) => void
  /** 점이 없을 때 처음 보일 곳 */
  fallbackView?: { center: [number, number]; zoom: number } | null
  /** 페이지 안에 놓인 지도는 두 손가락으로만 움직여 한 손가락 스크롤을 막지 않는다 */
  cooperative?: boolean
  label: string
  /** 지도를 그리지 못했을 때 */
  onFail?: () => void
}

export function MapView({ stops = [], pin = null, onPick, fallbackView = null, cooperative = false, label, onFail }: MapViewProps): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<{ lib: MapLib; map: MlMap } | null>(null)
  const markers = useRef<Marker[]>([])
  /** 마지막으로 맞춘 점들(순서 무관). 같은 점들이면 순서만 바뀐 것이라 화면을 옮기지 않는다 */
  const fittedKey = useRef('')
  const pinMarker = useRef<Marker | null>(null)
  const pickRef = useRef(onPick)
  pickRef.current = onPick
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const failRef = useRef(onFail)
  failRef.current = onFail

  // 지도 만들기 — 한 번만. 처음 보일 곳은 그때의 점들로 정한다
  const firstView = useRef({ stops, pin, fallbackView })
  useEffect(() => {
    let cancelled = false
    let created: MlMap | null = null
    loadMapLib()
      .then((lib) => {
        if (cancelled || box.current === null) return
        const { stops: s, pin: p, fallbackView: f } = firstView.current
        const points = p !== null ? [p] : s
        const view = points.length === 1 ? { center: [points[0]!.lng, points[0]!.lat] as [number, number], zoom: 15 } : (f ?? { center: [0, 20] as [number, number], zoom: 1 })
        created = new lib.Map({
          container: box.current,
          style: MAP_STYLE,
          center: view.center,
          zoom: view.zoom,
          attributionControl: { compact: true },
          cooperativeGestures: cooperative,
          dragRotate: false,
          pitchWithRotate: false,
          locale: {
            'CooperativeGesturesHandler.WindowsHelpText': 'Ctrl 키를 누른 채 스크롤하면 확대·축소돼요',
            'CooperativeGesturesHandler.MacHelpText': '⌘ 키를 누른 채 스크롤하면 확대·축소돼요',
            'CooperativeGesturesHandler.MobileHelpText': '두 손가락으로 지도를 움직여요',
          },
        })
        created.touchZoomRotate.disableRotation()
        const bounds = points.length > 1 ? boundsOf(points) : null
        if (bounds !== null) created.fitBounds(bounds, { padding: 48, maxZoom: 16, duration: 0 })
        fittedKey.current = placesKey(s)
        created.on('click', (e) => pickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }))
        created.on('load', () => {
          if (cancelled || created === null) return
          created.addSource(LINE_SOURCE, { type: 'geojson', data: lineData([]) })
          created.addLayer({
            id: LINE_SOURCE,
            type: 'line',
            source: LINE_SOURCE,
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': '#2b78ca', 'line-width': 3, 'line-opacity': 0.85 },
          })
          map.current = { lib, map: created }
          setReady(true)
        })
        created.on('error', (e) => {
          // 타일 하나 실패는 넘긴다. 스타일조차 못 받아 load 전이면 실패로 본다
          if (map.current === null && !cancelled && created !== null && !created.isStyleLoaded()) {
            console.warn('map error', e.error)
            setFailed(true)
            failRef.current?.()
          }
        })
      })
      .catch(() => {
        if (cancelled) return
        setFailed(true)
        failRef.current?.()
      })
    return () => {
      cancelled = true
      markers.current = []
      pinMarker.current = null
      map.current = null
      created?.remove()
    }
  }, [cooperative])

  // 번호 핀과 직선 — 점이 바뀌면 다시 그린다
  const stopsKey = stops.map((s) => `${s.id}:${s.number}:${s.lat}:${s.lng}:${s.title}`).join('|')
  useEffect(() => {
    const m = map.current
    if (!ready || m === null) return
    for (const marker of markers.current) marker.remove()
    markers.current = stops.map((s) =>
      new m.lib.Marker({ element: pinElement(String(s.number), 'stop') })
        .setLngLat([s.lng, s.lat])
        .setPopup(new m.lib.Popup({ offset: 18, closeButton: false }).setText(`${s.number}. ${s.title}`))
        .addTo(m.map),
    )
    m.map.getSource<GeoJSONSource>(LINE_SOURCE)?.setData(lineData(stops))
    // 날짜를 바꿔 다른 점들이 오면 그 점들이 다 보이게 옮긴다
    const key = placesKey(stops)
    if (key !== fittedKey.current && stops.length > 0) {
      fittedKey.current = key
      if (stops.length === 1) m.map.jumpTo({ center: [stops[0]!.lng, stops[0]!.lat], zoom: 15 })
      else m.map.fitBounds(boundsOf(stops)!, { padding: 48, maxZoom: 16, duration: 0 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stopsKey 가 stops 내용을 대신한다
  }, [ready, stopsKey])

  // 고르는 핀
  useEffect(() => {
    const m = map.current
    if (!ready || m === null) return
    if (pin === null) {
      pinMarker.current?.remove()
      pinMarker.current = null
      return
    }
    if (pinMarker.current === null) {
      const marker = new m.lib.Marker({ element: pinElement('', 'pick'), draggable: onPick !== undefined, anchor: 'bottom' })
      marker.on('dragend', () => {
        const at = marker.getLngLat()
        pickRef.current?.({ lat: at.lat, lng: at.lng })
      })
      pinMarker.current = marker.setLngLat([pin.lng, pin.lat]).addTo(m.map)
    } else {
      pinMarker.current.setLngLat([pin.lng, pin.lat])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 좌표만 본다
  }, [ready, pin?.lat, pin?.lng])

  return (
    <div className="map-view" role="region" aria-label={label}>
      <div ref={box} className="map-canvas" />
      {!ready && !failed && <p className="map-status">지도를 불러오는 중…</p>}
      {failed && <p className="map-status">지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>}
    </div>
  )
}
