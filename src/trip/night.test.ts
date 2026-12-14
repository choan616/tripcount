// 밤 판정(저녁 7시~아침 6시) 경계 확인
import { describe, expect, it } from 'vitest'
import { isNight } from './night.ts'

const at = (h: number, m = 0): Date => new Date(2027, 0, 21, h, m)

describe('isNight', () => {
  it('저녁 7시부터 밤', () => {
    expect(isNight(at(18, 59))).toBe(false)
    expect(isNight(at(19, 0))).toBe(true)
    expect(isNight(at(23, 59))).toBe(true)
  })
  it('아침 6시 전까지 밤', () => {
    expect(isNight(at(0, 0))).toBe(true)
    expect(isNight(at(5, 59))).toBe(true)
    expect(isNight(at(6, 0))).toBe(false)
    expect(isNight(at(12, 0))).toBe(false)
  })
})
