// 시각 셈 고정 — 분 바꾸기, 23:59 에서 멈추기, 휠 분 목록·기본값 (D-96·97)
import { describe, expect, it } from 'vitest'
import { defaultClock, fromMinutes, minuteOptions, toMinutes } from './clock.ts'

describe('toMinutes · fromMinutes', () => {
  it('오가며 같은 값', () => {
    expect(toMinutes('09:30')).toBe(570)
    expect(fromMinutes(570)).toBe('09:30')
    expect(toMinutes('00:00')).toBe(0)
    expect(fromMinutes(0)).toBe('00:00')
  })
  it('형식이 틀리면 null', () => {
    expect(toMinutes('24:00')).toBeNull()
    expect(toMinutes('9:30')).toBeNull()
    expect(toMinutes('')).toBeNull()
  })
  it('자정을 넘기면 23:59, 0 밑은 00:00', () => {
    expect(fromMinutes(24 * 60 + 30)).toBe('23:59')
    expect(fromMinutes(-10)).toBe('00:00')
  })
})

describe('minuteOptions', () => {
  it('5분 간격 12칸', () => {
    expect(minuteOptions(30)).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55])
    expect(minuteOptions(null)).toHaveLength(12)
  })
  it('5분 단위가 아닌 지금 값은 끼워 둔다', () => {
    expect(minuteOptions(7)).toEqual([0, 5, 7, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55])
  })
})

describe('defaultClock', () => {
  it('시작은 09:00', () => {
    expect(defaultClock('startTime', '')).toBe('09:00')
  })
  it('끝은 시작 1시간 뒤, 시작이 없으면 10:00, 23:59 에서 멈춤', () => {
    expect(defaultClock('endTime', '14:20')).toBe('15:20')
    expect(defaultClock('endTime', '')).toBe('10:00')
    expect(defaultClock('endTime', '23:30')).toBe('23:59')
  })
})
