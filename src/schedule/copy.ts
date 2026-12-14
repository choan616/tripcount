// 이 여행에서 이미 쓴 위치 목록 — 호텔처럼 여러 날 쓰는 곳을 새 일정에 다시 찾지 않고 불러온다 (D-80)
import type { ScheduleItem } from '../db/schema.ts'
import type { LatLng } from '../map/nominatim.ts'
import { hasCoords } from '../map/route.ts'

export interface KnownPlace {
  /** 장소 칸, 비었으면 일정 이름 */
  name: string
  /** 장소 칸 값. 비었으면 undefined */
  place?: string
  coords: LatLng
  /** 이 위치를 쓴 일정 중 대표(가장 가까운 앞날) — 목록 둘째 줄에 날짜·이름으로 보인다 */
  date: string
  title: string
}

/** 좌표를 소수 다섯째 자리(약 1m)로 묶어 같은 곳을 한 번만 보인다 */
function coordKey(p: LatLng): string {
  return `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`
}

/**
 * 위치가 있는 일정에서 같은 곳을 하나로 묶은 목록. 편집 중인 일정은 뺀다.
 * 기준 날짜 이전 날이 먼저(가까운 날부터, 어제의 호텔이 맨 위), 그다음 뒷날(가까운 날부터)
 */
export function knownPlaces(items: readonly ScheduleItem[], excludeId: string | null, aroundDate: string): KnownPlace[] {
  const rank = (date: string): [number, number] => (date <= aroundDate ? [0, -Date.parse(date)] : [1, Date.parse(date)])
  const sorted = items
    .filter((i) => i.id !== excludeId && hasCoords(i))
    .sort((a, b) => {
      const [ga, da] = rank(a.date)
      const [gb, db] = rank(b.date)
      return ga - gb || da - db || a.order - b.order
    })
  const seen = new Set<string>()
  const out: KnownPlace[] = []
  for (const item of sorted) {
    const coords = { lat: item.lat!, lng: item.lng! }
    const key = coordKey(coords)
    if (seen.has(key)) continue
    seen.add(key)
    const place = item.place?.trim() || undefined
    out.push({ name: place ?? item.title, ...(place !== undefined && { place }), coords, date: item.date, title: item.title })
  }
  return out
}
