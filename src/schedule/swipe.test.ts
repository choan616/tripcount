// 일정 날짜 넘기기 판단(방향 잠그기·저항·넘기기·옆 칩) 테스트
import { describe, expect, it } from 'vitest'
import type { DayTab } from './days.ts'
import { neighborTabKey, scrollUpAfterSwipe, swipeAxis, swipeOffset, swipeStep } from './swipe.ts'

describe('swipeAxis', () => {
  it('짧은 움직임은 아직 정하지 않는다', () => {
    expect(swipeAxis(5, 5)).toBeNull()
  })
  it('가로가 뚜렷하면 x', () => {
    expect(swipeAxis(-20, 6)).toBe('x')
  })
  it('비스듬하거나 세로면 y (세로 스크롤을 뺏지 않는다)', () => {
    expect(swipeAxis(12, 12)).toBe('y')
    expect(swipeAxis(2, 30)).toBe('y')
  })
})

describe('swipeOffset', () => {
  it('넘길 날이 있으면 손가락만큼', () => {
    expect(swipeOffset(-80, true, true)).toBe(-80)
  })
  it('끝날에서 더 밀면 덜 따라온다', () => {
    expect(swipeOffset(-100, true, false)).toBeCloseTo(-30)
    expect(swipeOffset(100, false, true)).toBeCloseTo(30)
  })
})

describe('swipeStep', () => {
  const W = 400
  it('폭의 1/4 넘게 왼쪽으로 밀면 다음 날', () => {
    expect(swipeStep(-120, 0, W, true, true)).toBe(1)
  })
  it('오른쪽으로 밀면 앞날', () => {
    expect(swipeStep(120, 0, W, true, true)).toBe(-1)
  })
  it('짧고 느리면 제자리', () => {
    expect(swipeStep(-60, -0.1, W, true, true)).toBe(0)
  })
  it('짧아도 빠르게 튕기면 넘긴다', () => {
    expect(swipeStep(-40, -0.8, W, true, true)).toBe(1)
  })
  it('튕긴 방향과 끝 위치가 반대면 제자리', () => {
    expect(swipeStep(-40, 0.8, W, true, true)).toBe(0)
  })
  it('넘길 날이 없으면 제자리', () => {
    expect(swipeStep(-200, 0, W, true, false)).toBe(0)
    expect(swipeStep(200, 0, W, false, true)).toBe(0)
  })
})

describe('neighborTabKey', () => {
  const tabs: DayTab[] = [
    { key: 'prep', label: '준비', dates: ['2027-01-18', '2027-01-19'] },
    { key: '2027-01-20', label: '01.20', dates: ['2027-01-20'] },
    { key: '2027-01-21', label: '01.21', dates: ['2027-01-21'] },
    { key: 'outside', label: '기간 밖', dates: [] },
  ]
  it('준비·기간 밖 칩도 순서대로 넘긴다', () => {
    expect(neighborTabKey(tabs, 'prep', 1)).toBe('2027-01-20')
    expect(neighborTabKey(tabs, '2027-01-21', 1)).toBe('outside')
    expect(neighborTabKey(tabs, '2027-01-20', -1)).toBe('prep')
  })
  it('끝에서는 null', () => {
    expect(neighborTabKey(tabs, 'prep', -1)).toBeNull()
    expect(neighborTabKey(tabs, 'outside', 1)).toBeNull()
    expect(neighborTabKey(tabs, null, 1)).toBeNull()
  })
})

describe('scrollUpAfterSwipe', () => {
  it('새 날 맨 위가 머리 밑에 숨어 있으면 그만큼 올린다', () => {
    expect(scrollUpAfterSwipe(-420, 140)).toBe(560)
  })
  it('이미 머리 바로 아래면 그대로', () => {
    expect(scrollUpAfterSwipe(140, 140)).toBe(0)
    expect(scrollUpAfterSwipe(139.5, 140)).toBe(0)
  })
  it('맨 위가 머리보다 아래 있어도 내리지 않는다', () => {
    expect(scrollUpAfterSwipe(300, 140)).toBe(0)
  })
})
