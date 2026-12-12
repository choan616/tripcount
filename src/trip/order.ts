// S1 여행 목록 묶기 — 진행 중 여행을 맨 위에 고정하고 나머지를 다가올·계획 중·지난 순으로 둔다 (F-02)
import type { IsoDate, Trip } from '../db/schema.ts'
import { tripStatus } from './dates.ts'

export interface TripGroups {
  ongoing: Trip[]
  upcoming: Trip[]
  planning: Trip[]
  past: Trip[]
}

export function groupTrips(trips: readonly Trip[], today: IsoDate): TripGroups {
  const groups: TripGroups = { ongoing: [], upcoming: [], planning: [], past: [] }
  for (const trip of trips) groups[tripStatus(trip, today)].push(trip)
  const byStart = (a: Trip, b: Trip): number => (a.startDate ?? '').localeCompare(b.startDate ?? '')
  groups.ongoing.sort(byStart)
  groups.upcoming.sort(byStart)
  groups.past.sort((a, b) => byStart(b, a))
  // 날짜가 없으니 최근에 만든 것부터
  groups.planning.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return groups
}

/** 홈 위쪽에 크게 보여 줄 여행. 진행 중 → 가장 가까운 다가올 여행 → 없음 */
export function featuredTrip(groups: TripGroups): Trip | null {
  return groups.ongoing[0] ?? groups.upcoming[0] ?? null
}
