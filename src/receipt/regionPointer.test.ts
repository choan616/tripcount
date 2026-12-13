// S8 드래그 점 계산 테스트 — 움직임 환산·사진 밖으로 안 나감·사각형·가까운 모서리 (D-76)
import { describe, expect, it } from 'vitest'
import { isTooSmall, movePoint, nearerCorner, rectFrom, screenDistance } from './regionPointer.ts'

const size = { width: 200, height: 400 }

describe('movePoint', () => {
  it('화면 px 를 지금 보이는 사진 크기로 나눠 옮긴다', () => {
    expect(movePoint({ x: 0.5, y: 0.5 }, 20, -40, size)).toEqual({ x: 0.6, y: 0.4 })
  })

  it('확대하면 같은 손가락 움직임에 덜 움직인다', () => {
    const zoomed = movePoint({ x: 0.5, y: 0.5 }, 20, 0, { width: 800, height: 1600 })
    expect(zoomed.x).toBeCloseTo(0.525)
  })

  it('사진 밖으로 나가지 않는다', () => {
    expect(movePoint({ x: 0.9, y: 0.1 }, 100, -100, size)).toEqual({ x: 1, y: 0 })
  })

  it('사진 크기를 모르면 그대로 둔다', () => {
    expect(movePoint({ x: 0.3, y: 0.3 }, 10, 10, { width: 0, height: 0 })).toEqual({ x: 0.3, y: 0.3 })
  })
})

describe('rectFrom', () => {
  it('어느 모서리에서 시작해도 같은 사각형', () => {
    const r = rectFrom({ x: 0.8, y: 0.6 }, { x: 0.2, y: 0.5 })
    expect(r.x).toBeCloseTo(0.2)
    expect(r.y).toBeCloseTo(0.5)
    expect(r.width).toBeCloseTo(0.6)
    expect(r.height).toBeCloseTo(0.1)
  })

  it('점 하나만 찍은 사각형은 너무 작다', () => {
    expect(isTooSmall(rectFrom({ x: 0.4, y: 0.4 }, { x: 0.4, y: 0.4 }))).toBe(true)
    expect(isTooSmall(rectFrom({ x: 0.1, y: 0.4 }, { x: 0.6, y: 0.43 }))).toBe(false)
  })
})

describe('nearerCorner', () => {
  it('화면 거리로 가까운 모서리를 고른다', () => {
    expect(nearerCorner({ x: 0.25, y: 0.5 }, { x: 0.2, y: 0.5 }, { x: 0.8, y: 0.55 }, size)).toBe('start')
    expect(nearerCorner({ x: 0.7, y: 0.56 }, { x: 0.2, y: 0.5 }, { x: 0.8, y: 0.55 }, size)).toBe('end')
  })
})

describe('screenDistance', () => {
  it('확대하면 같은 사진 거리가 화면에서 멀어진다', () => {
    expect(screenDistance({ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.1 }, size)).toBeCloseTo(60)
    expect(screenDistance({ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.1 }, { width: 800, height: 1600 })).toBeCloseTo(240)
  })
})
