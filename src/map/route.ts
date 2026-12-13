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
