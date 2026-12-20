// '내 위치' — 폰 위치를 한 번 받아 좌표로 (D-126). 계속 따라가지 않는다
import type { LatLng } from './nominatim.ts'

/** 실패 까닭을 한국어로. code 는 GeolocationPositionError 의 1(권한)·2(못 받음)·3(시간 초과) */
export function geolocationMessage(code: number): string {
  if (code === 1) return '위치 권한이 꺼져 있어요. 아이폰 설정 > 개인정보 보호 > 위치 서비스에서 사파리(웹 사이트) 위치를 허용해 주세요.'
  if (code === 3) return '위치를 받는 데 너무 오래 걸렸어요. 잠시 뒤 다시 눌러 주세요.'
  return '지금 위치를 받지 못했어요. 잠시 뒤 다시 눌러 주세요.'
}

/** geo 를 넘기지 않으면 브라우저 것을 쓴다. null 은 위치 기능이 없는 브라우저(테스트용) */
export function currentPosition(given?: Geolocation | null): Promise<LatLng> {
  const geo = given === undefined ? (typeof navigator === 'undefined' ? undefined : navigator.geolocation) : given
  return new Promise((resolve, reject) => {
    if (geo === undefined || geo === null) {
      reject(new Error('이 브라우저는 위치를 알려 주지 않아요.'))
      return
    }
    geo.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => reject(new Error(geolocationMessage(err.code))),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    )
  })
}
