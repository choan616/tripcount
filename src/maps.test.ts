// 구글 지도 링크 고정 — 인코딩, 장소 없는 일정 건너뛰기, 5곳 단위 나누기
import { describe, expect, it } from 'vitest'
import { placeSearchUrl, routeStopCount, routeUrls } from './maps.ts'

function params(url: string): URLSearchParams {
  return new URL(url).searchParams
}

describe('placeSearchUrl', () => {
  it('장소 이름을 인코딩해 검색 링크로', () => {
    const url = placeSearchUrl({ place: '오사카성, 오사카' })!
    expect(url.startsWith('https://www.google.com/maps/search/?api=1&')).toBe(true)
    expect(url).toContain('%2C')
    expect(params(url).get('query')).toBe('오사카성, 오사카')
  })
  it('좌표가 있으면 좌표, 장소 ID 는 함께', () => {
    const url = placeSearchUrl({ place: '오사카성', lat: 34.6873, lng: 135.5262, placeId: 'abc' })!
    expect(params(url).get('query')).toBe('34.6873,135.5262')
    expect(params(url).get('query_place_id')).toBe('abc')
  })
  it('장소가 비면 null', () => {
    expect(placeSearchUrl({ place: '  ' })).toBeNull()
    expect(placeSearchUrl({})).toBeNull()
  })
})

describe('routeUrls', () => {
  const at = (place: string) => ({ place })

  it('두 곳 미만이면 링크가 없다', () => {
    expect(routeUrls([at('A')])).toEqual([])
    expect(routeUrls([at('A'), {}])).toEqual([])
  })

  it('장소 없는 일정을 건너뛰고 경유지를 | 로 잇는다', () => {
    const [url, ...rest] = routeUrls([at('간사이공항'), {}, at('도톤보리'), at('오사카성')])
    expect(rest).toEqual([])
    expect(url!.startsWith('https://www.google.com/maps/dir/?api=1&')).toBe(true)
    const p = params(url!)
    expect(p.get('origin')).toBe('간사이공항')
    expect(p.get('waypoints')).toBe('도톤보리')
    expect(p.get('destination')).toBe('오사카성')
  })

  it('5곳이 넘으면 도착지를 다음 출발지로 이어 나눈다 (모바일 경유지 3개)', () => {
    const stops = ['1', '2', '3', '4', '5', '6', '7'].map(at)
    const raw = routeUrls(stops)
    expect(raw[0]).toContain('waypoints=2%7C3%7C4')
    const urls = raw.map(params)
    expect(urls).toHaveLength(2)
    expect(urls[0]!.get('origin')).toBe('1')
    expect(urls[0]!.get('waypoints')).toBe('2|3|4')
    expect(urls[0]!.get('destination')).toBe('5')
    expect(urls[1]!.get('origin')).toBe('5')
    expect(urls[1]!.get('waypoints')).toBe('6')
    expect(urls[1]!.get('destination')).toBe('7')
    expect(routeStopCount([...stops, {}])).toBe(7)
  })

  it('정확히 5곳이면 링크 하나', () => {
    expect(routeUrls(['1', '2', '3', '4', '5'].map(at))).toHaveLength(1)
  })

  it('경유지 장소 ID 는 전부 있을 때만 보낸다', () => {
    const p = params(routeUrls([{ place: 'A', placeId: 'a' }, { place: 'B', placeId: 'b' }, { place: 'C' }])[0]!)
    expect(p.get('origin_place_id')).toBe('a')
    expect(p.get('waypoint_place_ids')).toBe('b')
    expect(p.get('destination_place_id')).toBeNull()
    const q = params(routeUrls([{ place: 'A' }, { place: 'B' }, { place: 'C', placeId: 'c' }, { place: 'D' }])[0]!)
    expect(q.get('waypoint_place_ids')).toBeNull()
  })
})
