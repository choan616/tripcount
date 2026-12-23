// MapLibre + OpenFreeMap 지도 하나 — 번호 핀과 순서대로 잇는 직선, 또는 눌러서 옮기는 핀 하나 (v1-2, D-54)
import { useEffect, useRef, useState } from 'react'
import type { Feature, LineString } from 'geojson'
import type { GeoJSONSource, Map as MlMap, Marker } from 'maplibre-gl'
import type { LatLng } from './nominatim.ts'
import { boundsOf, type MapFocus, type MapStop } from './route.ts'

/** OpenFreeMap 기본 스타일 중 bright(openfreemap.org/quick_start, 2026-12 확인). liberty 는 아이콘·건물이 많아 복잡해 바꿨다(D-149). 키·가입 없음. 출처 표기는 스타일이 지도 구석에 넣는다 */
export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/bright'

type MapLib = typeof import('maplibre-gl')
let loading: Promise<MapLib> | null = null

/** 지도 라이브러리는 처음 지도를 열 때만 받는다 — 앱 시작 묶음에 넣지 않는다 */
export function loadMapLib(): Promise<MapLib> {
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
/**
 * 폭 640px 이하 지도에서 MapLibre 는 출처를 펼친 채 띄우고 지도를 끌 때 접는다. 하루 지도는 두 손가락으로만 움직여 거의 안 접혀
 * 출처 글이 지도를 오래 가렸다. OSMF 출처 지침(osmfoundation.org/wiki/Attribution, 2026-12 확인)은 처음 보인 뒤 5초가 지나거나
 * 지도를 만지면 접어도 되고 구석 (i) 단추로 다시 볼 수 있으면 된다고 한다 — 그대로 5초 뒤·누르면 접는다
 */
export const ATTRIBUTION_SHOW_MS = 5000

/** 펼쳐진 출처(compact)를 (i) 단추로 접는다. 넓은 지도처럼 compact 가 아니면 건드리지 않는다 */
export function collapseAttribution(root: ParentNode): boolean {
  const el = root.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact')
  if (el === null || !el.classList.contains('maplibregl-compact-show')) return false
  el.classList.remove('maplibregl-compact-show')
  el.removeAttribute('open')
  return true
}
/** 이만큼 지나도 스타일이 다 안 그려지면 실패로 본다 */
const LOAD_TIMEOUT_MS = 20_000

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
  /** 값이 바뀌면(지도 상자를 크게·작게 바꿀 때) 새 크기에 맞춰 점들을 다시 다 보이게 한다 */
  refit?: unknown
  /** 지도를 그리지 못했을 때. reason 은 까닭(아이폰에서 원인을 알 수 있게 작게 보인다) */
  onFail?: (reason: string, staleApp?: boolean) => void
  /** 이 번호 핀으로 옮기고 이름 말풍선을 연다. seq 가 바뀔 때마다 */
  focus?: MapFocus | null
  /** 값이 바뀔 때마다 고르는 핀(pin)으로 지도를 옮긴다 — 검색 결과를 고르면 그곳으로 */
  centerOnPin?: number
  /** 지도가 멈출 때마다 보이는 상자와 줌을 알린다(근처 분류 찾기, D-126) */
  onViewChange?: (box: [[number, number], [number, number]], zoom: number) => void
}

export function MapView({ stops = [], pin = null, onPick, fallbackView = null, cooperative = false, label, refit, onFail, focus = null, centerOnPin, onViewChange }: MapViewProps): React.JSX.Element {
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
  /** 실패 까닭 — 아이폰에서 왜 안 뜨는지 알 수 있게 작게 보인다 */
  const [reason, setReason] = useState('')
  /** '다시 불러오기'를 누를 때마다 늘려 지도를 새로 만든다 */
  const [attempt, setAttempt] = useState(0)
  const failRef = useRef(onFail)
  failRef.current = onFail
  const viewRef = useRef(onViewChange)
  viewRef.current = onViewChange

  // 지도 만들기 — 한 번만. 처음 보일 곳은 그때의 점들로 정한다
  const firstView = useRef({ stops, pin, fallbackView })
  useEffect(() => {
    let cancelled = false
    let created: MlMap | null = null
    let timer = 0
    let attribTimer = 0
    setFailed(false)
    setReady(false)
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
        created.on('click', (e) => {
          if (box.current !== null) collapseAttribution(box.current)
          pickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng })
        })
        created.on('load', () => {
          if (cancelled || created === null) return
          created.addSource(LINE_SOURCE, { type: 'geojson', data: lineData([]) })
          created.addLayer({
            id: LINE_SOURCE,
            type: 'line',
            source: LINE_SOURCE,
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            // 선은 먹색(--ink, MapLibre 는 CSS 변수를 못 읽어 값을 적는다). 코럴 번호 핀이 선 위에서 또렷하게 뜬다 (D-74)
            paint: { 'line-color': '#1d2024', 'line-width': 3, 'line-opacity': 0.85 },
          })
          window.clearTimeout(timer)
          map.current = { lib, map: created }
          setReady(true)
          const report = (): void => {
            if (created === null) return
            const b = created.getBounds()
            viewRef.current?.(
              [
                [b.getWest(), b.getSouth()],
                [b.getEast(), b.getNorth()],
              ],
              created.getZoom(),
            )
          }
          created.on('moveend', report)
          report()
          attribTimer = window.setTimeout(() => {
            if (box.current !== null) collapseAttribution(box.current)
          }, ATTRIBUTION_SHOW_MS)
        })
        // 스타일 주소를 못 받거나 WebGL 을 못 만들면 바로 실패, 그 밖의 오류(타일·글꼴 하나)는 넘긴다.
        // 그래도 한참 안 뜨면 실패로 본다 — 타일 하나가 실패했다고 지도를 통째로 버리지 않는다
        const fail = (why: string): void => {
          if (cancelled || map.current !== null) return
          window.clearTimeout(timer)
          setReason(why)
          setFailed(true)
          failRef.current?.(why)
        }
        timer = window.setTimeout(() => fail('시간 초과'), LOAD_TIMEOUT_MS)
        created.on('error', (e: { error?: { message?: string; url?: string; status?: number } }) => {
          const url = e.error?.url ?? ''
          console.warn('map error', e.error)
          if (url.startsWith(MAP_STYLE)) fail(`스타일 ${e.error?.status ?? ''}`.trim())
        })
        created.on('webglcontextlost', () => fail('WebGL 끊김'))
      })
      .catch((e: unknown) => {
        if (cancelled) return
        const why = `지도 라이브러리: ${e instanceof Error ? e.message : String(e)}`
        setReason(why)
        setFailed(true)
        failRef.current?.(why)
      })
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      window.clearTimeout(attribTimer)
      markers.current = []
      pinMarker.current = null
      map.current = null
      created?.remove()
    }
  }, [cooperative, attempt])

  // 지도 위 두 손가락 벌리기를 브라우저가 화면 전체 확대로도 받는다. 지도 상자에서는 그 확대를 막아 손가락 동작이 지도에만 가게 한다.
  // 아이폰 사파리는 gesture* 를 막아야 하고(user-scalable 을 무시함), 안드로이드 크롬은 두 손가락 터치의 기본 동작을 막아야 한다.
  // 지도는 안쪽 캔버스 상자에서 같은 터치를 먼저 받아 따로 확대한다(기본 동작만 막고 전달은 막지 않는다)
  useEffect(() => {
    const el = box.current
    if (el === null) return
    const stop = (e: Event): void => e.preventDefault()
    const stopPinch = (e: TouchEvent): void => {
      if (e.touches.length > 1 && e.cancelable) e.preventDefault()
    }
    const gestures = ['gesturestart', 'gesturechange', 'gestureend']
    for (const type of gestures) el.addEventListener(type, stop, { passive: false })
    el.addEventListener('touchstart', stopPinch, { passive: false })
    el.addEventListener('touchmove', stopPinch, { passive: false })
    return () => {
      for (const type of gestures) el.removeEventListener(type, stop)
      el.removeEventListener('touchstart', stopPinch)
      el.removeEventListener('touchmove', stopPinch)
    }
  }, [])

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

  // 상자 크기가 바뀌면 새 크기로 다시 맞춘다. 처음 그릴 때는 건너뛴다
  const lastRefit = useRef(refit)
  useEffect(() => {
    const m = map.current
    if (!ready || m === null || lastRefit.current === refit) return
    lastRefit.current = refit
    m.map.resize() // CSS 로 높이가 바뀐 것을 바로 반영한다(ResizeObserver 를 기다리지 않음)
    if (stops.length === 1) m.map.jumpTo({ center: [stops[0]!.lng, stops[0]!.lat] })
    else if (stops.length > 1) m.map.fitBounds(boundsOf(stops)!, { padding: 48, maxZoom: 16, duration: 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refit 이 바뀔 때만
  }, [ready, refit])

  // 목록에서 고른 핀으로 옮기고 그 핀 말풍선만 연다. 핀을 다시 그린 뒤에 돌도록 위 효과 다음에 둔다
  useEffect(() => {
    const m = map.current
    if (!ready || m === null || focus === null) return
    const i = stops.findIndex((s) => s.id === focus.id)
    if (i < 0) return
    const s = stops[i]!
    m.map.resize() // 방금 펼친 카드면 상자 크기를 먼저 맞춘다
    m.map.easeTo({ center: [s.lng, s.lat], zoom: Math.max(m.map.getZoom(), 15), duration: 400 })
    markers.current.forEach((marker, j) => {
      const open = marker.getPopup()?.isOpen() ?? false
      if ((j === i) !== open) marker.togglePopup()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seq 가 바뀔 때·지도가 준비될 때만
  }, [ready, focus?.seq])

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

  // 검색 결과를 고르면 그 핀으로 옮긴다. 처음 그릴 때(이미 그 자리에서 열림)는 건너뛴다
  const lastCenter = useRef(centerOnPin)
  useEffect(() => {
    const m = map.current
    if (!ready || m === null || pin === null || lastCenter.current === centerOnPin) return
    lastCenter.current = centerOnPin
    m.map.easeTo({ center: [pin.lng, pin.lat], zoom: Math.max(m.map.getZoom(), 16), duration: 400 })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- centerOnPin 이 바뀔 때만
  }, [ready, centerOnPin])

  return (
    <div className="map-view" role="region" aria-label={label}>
      <div ref={box} className="map-canvas" />
      {!ready && !failed && <p className="map-status">지도를 불러오는 중…</p>}
      {failed && (
        <div className="map-status">
          <p>지도를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</p>
          {reason !== '' && <p className="map-reason">({reason})</p>}
          <button type="button" className="text-button" onClick={() => setAttempt((n) => n + 1)}>
            다시 불러오기
          </button>
        </div>
      )}
    </div>
  )
}
