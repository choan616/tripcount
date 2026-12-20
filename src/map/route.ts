// S3 하루 지도에 찍을 점 고르기 — 좌표가 있는 일정만 화면 순서(D-55)대로 번호를 매긴다 (v1-2, D-54)
import type { ScheduleItem } from '../db/schema.ts'
import { isValidLatLng, type LatLng } from './nominatim.ts'

export interface MapStop extends LatLng {
  id: string
  /** 1부터. 좌표 없는 일정은 건너뛰므로 화면 순번과 다를 수 있다 */
  number: number
  title: string
}

/** 하루 지도에서 보일 핀 하나. seq 가 바뀔 때마다 그 핀으로 옮긴다(같은 핀을 다시 눌러도) */
export interface MapFocus {
  id: string
  seq: number
}

export function hasCoords(item: Pick<ScheduleItem, 'lat' | 'lng'>): item is { lat: number; lng: number } {
  return item.lat !== undefined && item.lng !== undefined && isValidLatLng({ lat: item.lat, lng: item.lng })
}

/** items 는 이미 화면 순서다. 순서를 바꾸지 않는다 */
export function mapStops(items: readonly ScheduleItem[]): { stops: MapStop[]; missing: ScheduleItem[] } {
  const stops: MapStop[] = []
  const missing: ScheduleItem[] = []
  for (const item of items) {
    if (hasCoords(item)) stops.push({ id: item.id, number: stops.length + 1, title: item.title, lat: item.lat!, lng: item.lng! })
    else missing.push(item)
  }
  return { stops, missing }
}

/** [[서, 남], [동, 북]]. 점이 없으면 null */
export function boundsOf(points: readonly LatLng[]): [[number, number], [number, number]] | null {
  if (points.length === 0) return null
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  for (const p of points) {
    w = Math.min(w, p.lng)
    e = Math.max(e, p.lng)
    s = Math.min(s, p.lat)
    n = Math.max(n, p.lat)
  }
  return [
    [w, s],
    [e, n],
  ]
}

/** 지도에서 고르기를 처음 열 때의 중심. 여행 나라 중심(없으면 null) */
const COUNTRY_CENTERS: Record<string, { center: [number, number]; zoom: number }> = {
  JP: { center: [137.5, 36.5], zoom: 4.3 },
  KR: { center: [127.8, 36.3], zoom: 5.5 },
  TW: { center: [120.9, 23.7], zoom: 6 },
  PT: { center: [-8.2, 39.6], zoom: 5.5 },
  ES: { center: [-3.7, 40.2], zoom: 5 },
  FR: { center: [2.4, 46.6], zoom: 5 },
  IT: { center: [12.5, 42.5], zoom: 5 },
  DE: { center: [10.4, 51.1], zoom: 5 },
  GB: { center: [-2.5, 54], zoom: 5 },
  US: { center: [-98.5, 39.5], zoom: 3 },
  CN: { center: [104, 35], zoom: 3.5 },
  HK: { center: [114.17, 22.32], zoom: 10 },
  TH: { center: [101, 13.5], zoom: 5 },
  VN: { center: [106, 16], zoom: 5 },
  PH: { center: [122, 12.5], zoom: 5 },
  SG: { center: [103.82, 1.35], zoom: 10.5 },
  AU: { center: [134, -26], zoom: 3.5 },
  CA: { center: [-100, 58], zoom: 3 },
}

export function countryView(countries: readonly string[]): { center: [number, number]; zoom: number } | null {
  for (const c of countries) {
    const v = COUNTRY_CENTERS[c.toUpperCase()]
    if (v !== undefined) return v
  }
  return null
}

export interface MapCamera {
  center: [number, number]
  zoom: number
}

/** 이 여행에서 이미 찍은 곳들. 같은 날 점이 있으면 그날 것, 없으면 여행 전체 */
export function tripPoints(items: readonly Pick<ScheduleItem, 'lat' | 'lng' | 'date' | 'id'>[], date: string, excludeId: string | null): LatLng[] {
  const placed = items.filter((i) => i.id !== excludeId && hasCoords(i))
  const sameDay = placed.filter((i) => i.date === date)
  return (sameDay.length > 0 ? sameDay : placed).map((i) => ({ lat: i.lat!, lng: i.lng! }))
}

/**
 * 점들이 다 들어오는 대략의 카메라. 폰 지도 폭(약 300px)에 맞춘다 — MapLibre 는 줌 z 에서 경도 360도가 512·2^z px.
 * 너무 넓으면(여러 도시) 도시 줌 10 에서 멈추고, 한 점이면 15. 점이 없으면 null
 */
export function areaView(points: readonly LatLng[]): MapCamera | null {
  const b = boundsOf(points)
  if (b === null) return null
  const [[w, s], [e, n]] = b
  const center: [number, number] = [(w + e) / 2, (s + n) / 2]
  // 위도는 메르카토르로 늘어나므로 대략 1.3배로 친다
  const span = Math.max(e - w, (n - s) * 1.3)
  if (span < 1e-6) return { center, zoom: 15 }
  const zoom = Math.log2((300 * 360) / (512 * span))
  return { center, zoom: Math.min(15, Math.max(10, Math.round(zoom * 10) / 10)) }
}

/** 검색이 이 근처 결과를 먼저 보이게 하는 상자(Nominatim viewbox 는 순서만 바꾼다). 너무 좁지 않게 사방 0.3도 이상 넓힌다 */
export function searchArea(points: readonly LatLng[]): [[number, number], [number, number]] | null {
  const b = boundsOf(points)
  if (b === null) return null
  const pad = 0.3
  return [
    [Math.max(-180, b[0][0] - pad), Math.max(-90, b[0][1] - pad)],
    [Math.min(180, b[1][0] + pad), Math.min(90, b[1][1] + pad)],
  ]
}
