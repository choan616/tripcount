// 내 위치 받기 고정 — 성공 좌표, 권한·시간 초과 안내, 위치 기능 없는 브라우저 (D-126)
import { describe, expect, it } from 'vitest'
import { currentPosition, geolocationMessage } from './geolocate.ts'

function fakeGeo(result: { lat: number; lng: number } | { code: number }): Geolocation {
  return {
    getCurrentPosition: (ok: PositionCallback, fail?: PositionErrorCallback | null) => {
      if ('code' in result) fail?.({ code: result.code } as GeolocationPositionError)
      else ok({ coords: { latitude: result.lat, longitude: result.lng } } as GeolocationPosition)
    },
  } as unknown as Geolocation
}

describe('currentPosition', () => {
  it('받은 좌표를 돌려준다', async () => {
    await expect(currentPosition(fakeGeo({ lat: 34.68, lng: 135.18 }))).resolves.toEqual({ lat: 34.68, lng: 135.18 })
  })
  it('권한이 없으면 설정 안내를 담아 실패한다', async () => {
    await expect(currentPosition(fakeGeo({ code: 1 }))).rejects.toThrow('위치 권한')
  })
  it('위치 기능이 없으면 실패한다', async () => {
    await expect(currentPosition(null)).rejects.toThrow('위치를 알려 주지')
  })
  it('시간 초과와 그 밖의 실패 문구', () => {
    expect(geolocationMessage(3)).toContain('오래')
    expect(geolocationMessage(2)).toContain('받지 못했어요')
  })
})
