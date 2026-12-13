// 구글 지도로 넘기는 링크(Maps URLs) — API 키 없이 일정마다 '지도에서 보기'를 만든다 (F-27). 하루 '동선 열기'는 뺐다(D-72)
import type { ScheduleItem } from './db/schema.ts'

/**
 * 공식 문서(developers.google.com/maps/documentation/urls/get-started, 2026-12 확인):
 * 검색 `https://www.google.com/maps/search/?api=1&query=…[&query_place_id=…]`
 */
const SEARCH = 'https://www.google.com/maps/search/'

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

