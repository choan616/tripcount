// S1 여행 묶기 고정 — 진행 중 고정, 다가올 여행은 가까운 순, 지난 여행은 최근 순
import { describe, expect, it } from 'vitest'
import type { Trip } from '../db/schema.ts'
import { featuredTrip, groupTrips } from './order.ts'

function trip(id: string, startDate?: string, endDate?: string, createdAt = '2026-12-01T00:00'): Trip {
  return {
    id,
    name: id,
    countries: ['JP'],
    baseCurrency: 'JPY',
    homeCurrency: 'KRW',
    travelers: [],
    createdAt,
    ...(startDate !== undefined && { startDate }),
    ...(endDate !== undefined && { endDate }),
  }
}

describe('groupTrips', () => {
  const trips = [
    trip('past-old', '2025-05-01', '2025-05-03'),
    trip('next-far', '2027-05-01', '2027-05-03'),
    trip('plan-a', undefined, undefined, '2026-11-01T00:00'),
    trip('now', '2026-12-10', '2026-12-14'),
    trip('next-near', '2027-01-10', '2027-01-12'),
    trip('past-new', '2026-10-01', '2026-10-03'),
    trip('plan-b', undefined, undefined, '2026-12-01T00:00'),
  ]
  const groups = groupTrips(trips, '2026-12-12')

  it('상태별로 나누고 정렬한다', () => {
    expect(groups.ongoing.map((t) => t.id)).toEqual(['now'])
    expect(groups.upcoming.map((t) => t.id)).toEqual(['next-near', 'next-far'])
    expect(groups.planning.map((t) => t.id)).toEqual(['plan-b', 'plan-a'])
    expect(groups.past.map((t) => t.id)).toEqual(['past-new', 'past-old'])
  })

  it('진행 중이 있으면 그것, 없으면 가장 가까운 다가올 여행을 위에 둔다', () => {
    expect(featuredTrip(groups)?.id).toBe('now')
    expect(featuredTrip(groupTrips(trips, '2026-12-20'))?.id).toBe('next-near')
    expect(featuredTrip(groupTrips([trip('plan')], '2026-12-20'))).toBeNull()
  })
})
