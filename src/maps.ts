// 구글 지도로 넘기는 링크(Maps URLs) — API 키 없이 '지도에서 보기'와 하루 '동선 열기'를 만든다 (F-27)
import type { ScheduleItem } from './db/schema.ts'

/**
 * 공식 문서(developers.google.com/maps/documentation/urls/get-started, 2026-12 확인):
 * 검색 `https://www.google.com/maps/search/?api=1&query=…[&query_place_id=…]`,
 * 경로 `https://www.google.com/maps/dir/?api=1&origin=…&destination=…&waypoints=a|b`.
 * 경유지는 모바일 브라우저에서 3개까지라 출발·도착 포함 5곳씩 끊는다
 */
const SEARCH = 'https://www.google.com/maps/search/'
const DIR = 'https://www.google.com/maps/dir/'
export const MAX_STOPS_PER_ROUTE = 5

type Place = Pick<ScheduleItem, 'place' | 'placeId' | 'lat' | 'lng'>

/** 좌표가 있으면 좌표, 없으면 장소 이름. 둘 다 없으면 null — 그 일정은 지도에 못 넘긴다 */
export function placeQuery(item: Place): string | null {
  if (item.lat !== undefined && item.lng !== undefined) return `${item.lat},${item.lng}`
  const name = item.place?.trim()
  return name === undefined || name === '' ? null : name
}

export function placeSearchUrl(item: Place): string | null {
  const query = placeQuery(item)
  if (query === null) return null
  const params = new URLSearchParams({ api: '1', query })
  if (item.placeId !== undefined) params.set('query_place_id', item.placeId)
  return `${SEARCH}?${params.toString()}`
}

/**
 * 하루 일정을 이어 경로 링크로 만든다. items 는 이미 시간순이어야 한다.
 * 장소가 없는 일정은 건너뛰고, 두 곳이 안 되면 빈 배열이다.
 * 5곳이 넘으면 앞 링크의 도착지가 다음 링크의 출발지가 되게 나눈다
 */
export function routeUrls(items: readonly Place[]): string[] {
  const stops = items.filter((item) => placeQuery(item) !== null)
  const urls: string[] = []
  for (let i = 0; i < stops.length - 1; i += MAX_STOPS_PER_ROUTE - 1) {
    urls.push(routeUrl(stops.slice(i, i + MAX_STOPS_PER_ROUTE)))
  }
  return urls
}

function routeUrl(stops: readonly Place[]): string {
  const first = stops[0]!
  const last = stops[stops.length - 1]!
  const middle = stops.slice(1, -1)
  const params = new URLSearchParams({ api: '1', origin: placeQuery(first)!, destination: placeQuery(last)! })
  if (first.placeId !== undefined) params.set('origin_place_id', first.placeId)
  if (last.placeId !== undefined) params.set('destination_place_id', last.placeId)
  if (middle.length > 0) {
    params.set('waypoints', middle.map((s) => placeQuery(s)!).join('|'))
    // waypoint_place_ids 는 waypoints 와 같은 순서·개수여야 한다. 하나라도 없으면 이름만 보낸다
    if (middle.every((s) => s.placeId !== undefined)) {
      params.set('waypoint_place_ids', middle.map((s) => s.placeId!).join('|'))
    }
  }
  return `${DIR}?${params.toString()}`
}

/** 경로 링크로 이을 수 있는 장소 수 — '동선 열기 · 3곳' 표시에 쓴다 */
export function routeStopCount(items: readonly Place[]): number {
  return items.filter((item) => placeQuery(item) !== null).length
}
