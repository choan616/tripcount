// 붙은 머리 안에서 가장 가까운 날짜 칩 고르기 (D-122)
import { describe, expect, it } from 'vitest'
import { nearestChip } from './dayDrop.ts'

const chips = [
  { id: 'day:a', left: 16, right: 76 },
  { id: 'day:b', left: 84, right: 144 },
  { id: 'day:c', left: 152, right: 212 },
]

describe('nearestChip', () => {
  it('칩 안이면 그 칩', () => {
    expect(nearestChip(chips, 100, 375)).toBe('day:b')
  })
  it('칩 사이·바깥이면 가운데가 가장 가까운 칩', () => {
    expect(nearestChip(chips, 80, 375)).toBe('day:a')
    expect(nearestChip(chips, 300, 375)).toBe('day:c')
    expect(nearestChip(chips, 0, 375)).toBe('day:a')
  })
  it('화면 밖으로 밀려난 칩은 고르지 않는다', () => {
    const scrolled = [{ id: 'day:a', left: -70, right: -10 }, ...chips.slice(1)]
    expect(nearestChip(scrolled, 0, 375)).toBe('day:b')
  })
  it('칩이 없으면 null', () => {
    expect(nearestChip([], 50, 375)).toBeNull()
  })
})
