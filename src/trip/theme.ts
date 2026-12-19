// 여행 안 화면(일정·지출·준비물·결산·입력·영수증 확인) 머리 배경 그림 고르기 — 첫 나라에 랜드마크 그림이 있으면 그것(그림이 둘 이상이면 여행 이름에 든 도시), 없으면 기본 그림 넷 중 여행마다 정해진 하나, 나라가 없으면 모래색. 밤 판은 screens.css 가 .night 로 바꾼다 (D-83, D-84, D-88, D-108)
import type { Trip } from '../db/schema.ts'

/** 나라(ISO 2자리, 대문자) → 기본 랜드마크 그림 이름. 그림은 screens.css 의 `.hero-art-<이름>` 이 단다 */
const LANDMARK_ART: Readonly<Record<string, string>> = {
  JP: 'kobe',
  AU: 'sydney',
  PT: 'lisbon',
  TW: 'taipei',
  ES: 'barcelona',
  US: 'new-york',
  NL: 'amsterdam',
  GR: 'athens',
  TH: 'bangkok',
  DE: 'berlin',
  HU: 'budapest',
  EG: 'cairo',
  AE: 'dubai',
  HK: 'hong-kong',
  TR: 'istanbul',
  GB: 'london',
  MA: 'marrakech',
  MX: 'mexico-city',
  FR: 'paris',
  CZ: 'prague',
  BR: 'rio-de-janeiro',
  IT: 'rome',
  KR: 'seoul',
  SG: 'singapore',
  AT: 'vienna',
}

/** 한 나라에 그림이 더 있으면, 여행 이름(소문자로 비교)에 도시 이름이 들 때 기본 대신 그 그림 */
const CITY_ART: Readonly<Record<string, readonly { art: string; names: readonly string[] }[]>> = {
  JP: [{ art: 'tokyo', names: ['도쿄', '동경', 'tokyo', '東京'] }],
}

/** 랜드마크 그림 이름 모두 */
export const LANDMARK_NAMES: readonly string[] = [
  ...new Set([...Object.values(LANDMARK_ART), ...Object.values(CITY_ART).flatMap((list) => list.map((c) => c.art))]),
]

/** 랜드마크 그림이 없는 나라에 쓰는 기본 그림. 순서를 바꾸면 이미 있는 여행의 그림이 바뀐다 */
export const DEFAULT_ART = ['default-map', 'default-flight', 'default-sea', 'default-hills'] as const

/** 여행 id 로 기본 그림 하나를 고른다. 공유 여행은 두 폰에서 id 가 같아 같은 그림이 나온다 */
function defaultArtFor(tripId: string): string {
  let hash = 0
  for (const ch of tripId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return DEFAULT_ART[hash % DEFAULT_ART.length]!
}

/** 머리 그림 이름. 나라가 없으면 null(모래색) */
export function heroArt(trip: Pick<Trip, 'id' | 'name' | 'countries'>): string | null {
  const first = trip.countries[0]?.trim().toUpperCase()
  if (first === undefined || first === '') return null
  const name = trip.name.toLowerCase()
  const byCity = CITY_ART[first]?.find((c) => c.names.some((n) => name.includes(n)))
  if (byCity !== undefined) return byCity.art
  return LANDMARK_ART[first] ?? defaultArtFor(trip.id)
}

/** 머리에 붙일 클래스. 그림이 없으면 빈 문자열 */
export function heroArtClass(trip: Pick<Trip, 'id' | 'name' | 'countries'>): string {
  const art = heroArt(trip)
  return art === null ? '' : `hero-art hero-art-${art}`
}
