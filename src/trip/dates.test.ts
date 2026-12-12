// 날짜 계산·여행 상태 고정 — 계획 중/다가올/진행 중/지난 경계와 범위 표시
import { describe, expect, it } from 'vitest'
import {
  addDays,
  dayOfTrip,
  eachDay,
  formatTripRange,
  isIsoDate,
  todayIso,
  tripLengthDays,
  tripStatus,
  weekdayKo,
} from './dates.ts'

describe('날짜 계산', () => {
  it('달·해를 넘겨 더하고 범위를 펼친다', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(eachDay('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    expect(eachDay('2026-12-02', '2026-12-01')).toEqual([])
    expect(eachDay('2026-01-01', '2099-01-01')).toHaveLength(400)
  })
  it('없는 날짜를 거른다', () => {
    expect(isIsoDate('2026-02-29')).toBe(false)
    expect(isIsoDate('2028-02-29')).toBe(true)
    expect(isIsoDate('2026-2-1')).toBe(false)
  })
  it('오늘은 기기 현지 날짜', () => {
    expect(todayIso(new Date(2026, 11, 18, 23, 59))).toBe('2026-12-18')
  })
  it('요일', () => {
    expect(weekdayKo('2026-12-18')).toBe('금')
  })
})

describe('tripStatus', () => {
  const trip = { startDate: '2026-12-18', endDate: '2026-12-21' }
  it('경계일은 진행 중', () => {
    expect(tripStatus(trip, '2026-12-17')).toBe('upcoming')
    expect(tripStatus(trip, '2026-12-18')).toBe('ongoing')
    expect(tripStatus(trip, '2026-12-21')).toBe('ongoing')
    expect(tripStatus(trip, '2026-12-22')).toBe('past')
  })
  it('날짜가 없으면 계획 중', () => {
    expect(tripStatus({}, '2026-12-18')).toBe('planning')
  })
  it('며칠째와 길이', () => {
    expect(dayOfTrip(trip, '2026-12-19')).toBe(2)
    expect(dayOfTrip(trip, '2026-12-22')).toBeNull()
    expect(tripLengthDays(trip)).toBe(4)
    expect(tripLengthDays({})).toBeNull()
  })
  it('범위 표시', () => {
    expect(formatTripRange(trip)).toBe('12.18 – 12.21')
    expect(formatTripRange({ startDate: '2026-12-18', endDate: '2026-12-18' })).toBe('12.18')
    expect(formatTripRange({})).toBe('날짜 미정')
  })
})
