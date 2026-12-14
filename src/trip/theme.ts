// 여행 안 일정·지출 화면 머리 배경 그림 고르기 — 첫 나라에 그림이 있으면 그 클래스, 없으면 모래색 그대로 (D-83)
import type { Trip } from '../db/schema.ts'

/** 나라(ISO 2자리, 대문자) → 머리 그림 클래스. 그림은 screens.css 의 같은 이름 클래스가 단다 */
const HERO_ART: Readonly<Record<string, string>> = {
  JP: 'hero-art-kobe',
}

/** 첫 나라의 머리 그림 클래스. 그림이 없는 나라는 빈 문자열 */
export function heroArtClass(trip: Pick<Trip, 'countries'>): string {
  const first = trip.countries[0]?.toUpperCase()
  return first === undefined ? '' : (HERO_ART[first] ?? '')
}
