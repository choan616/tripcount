// 일정 줄 밀어서 수정·삭제(D-123)의 따라갈 거리와 열고 닫는 판단을 확인한다
import { describe, expect, it } from 'vitest'
import { rowSwipeOffset, rowSwipeOpen } from './rowSwipe.ts'

const W = 144

describe('rowSwipeOffset', () => {
  it('닫힌 줄은 왼쪽으로 민 만큼 따라오고 오른쪽으로는 움직이지 않는다', () => {
    expect(rowSwipeOffset(0, -60, W)).toBe(-60)
    expect(rowSwipeOffset(0, 40, W)).toBe(0)
  })
  it('다 열린 뒤 더 밀면 덜 따라온다', () => {
    expect(rowSwipeOffset(0, -244, W)).toBe(-W - 30)
    expect(rowSwipeOffset(-W, -20, W)).toBe(-W - 6)
  })
  it('열린 줄을 오른쪽으로 밀면 닫히는 쪽으로 오고 닫힘을 넘지 않는다', () => {
    expect(rowSwipeOffset(-W, 50, W)).toBe(-94)
    expect(rowSwipeOffset(-W, 300, W)).toBe(0)
  })
})

describe('rowSwipeOpen', () => {
  it('버튼 폭의 반 넘게 밀어 두면 열고, 덜 밀면 닫는다', () => {
    expect(rowSwipeOpen(0, -80, 0, W)).toBe(true)
    expect(rowSwipeOpen(0, -60, 0, W)).toBe(false)
  })
  it('열린 줄은 반 넘게 되밀면 닫힌다', () => {
    expect(rowSwipeOpen(-W, 80, 0, W)).toBe(false)
    expect(rowSwipeOpen(-W, 30, 0, W)).toBe(true)
  })
  it('짧게 튕기면 튕긴 쪽으로 열거나 닫는다', () => {
    expect(rowSwipeOpen(0, -30, -0.8, W)).toBe(true)
    expect(rowSwipeOpen(-W, 30, 0.8, W)).toBe(false)
  })
  it('너무 짧은 움직임은 빨라도 튕긴 것으로 보지 않는다', () => {
    expect(rowSwipeOpen(0, -10, -1, W)).toBe(false)
  })
})
