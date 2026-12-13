// 구글 지도 링크 고정 — 장소 이름 인코딩, 좌표·장소 ID, 빈 장소
import { describe, expect, it } from 'vitest'
import { placeSearchUrl } from './maps.ts'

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
