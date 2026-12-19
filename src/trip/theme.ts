// 여행 안 화면(일정·지출·준비물·결산·입력·영수증 확인) 머리 배경 그림 고르기 — 첫 나라에 랜드마크 그림이 있으면 그것, 없으면 기본 그림 넷 중 여행마다 정해진 하나, 나라가 없으면 모래색. 밤 판은 screens.css 가 .night 로 바꾼다 (D-83, D-84, D-88)
import type { Trip } from '../db/schema.ts'

/** 나라(ISO 2자리, 대문자) → 랜드마크 그림 이름. 그림은 screens.css 의 `.hero-art-<이름>` 이 단다 */
const LANDMARK_ART: Readonly<Record<string, string>> = {
  JP: 'kobe',
  AU: 'sydney',
  PT: 'lisbon',
  TW: 'taipei',
  ES: 'barcelona',
  US: 'new-york',
}

/** 랜드마크 그림이 없는 나라에 쓰는 기본 그림. 순서를 바꾸면 이미 있는 여행의 그림이 바뀐다 */
export const DEFAULT_ART = ['default-map', 'default-flight', 'default-sea', 'default-hills'] as const

/** 여행 id 로 기본 그림 하나를 고른다. 공유 여행은 두 폰에서 id 가 같아 같은 그림이 나온다 */
function defaultArtFor(tripId: string): string {
  let hash = 0
  for (const ch of tripId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return DEFAULT_ART[hash % DEFAULT_ART.length]!
}

/** 머리 그림 이름. 나라가 없으면 null(모래색) */
export function heroArt(trip: Pick<Trip, 'id' | 'countries'>): string | null {
  const first = trip.countries[0]?.trim().toUpperCase()
  if (first === undefined || first === '') return null
  return LANDMARK_ART[first] ?? defaultArtFor(trip.id)
}

/** 머리에 붙일 클래스. 그림이 없으면 빈 문자열 */
export function heroArtClass(trip: Pick<Trip, 'id' | 'countries'>): string {
  const art = heroArt(trip)
  return art === null ? '' : `hero-art hero-art-${art}`
}
