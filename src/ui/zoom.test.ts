// 사진 확대 셈 테스트 — 맞춤 크기, 두 손가락 확대 중심 유지, 이동 한계, 두 번 누르기
import { describe, expect, it } from 'vitest'
import { clampView, doubleTapView, fitSize, MAX_SCALE, panView, pinchView, RESET, TAP_SCALE } from './zoom.ts'

const stage = { width: 400, height: 800 }

describe('사진 확대 셈', () => {
  it('사진을 무대에 맞춘 크기', () => {
    expect(fitSize({ width: 1000, height: 2000 }, stage)).toEqual({ width: 400, height: 800 })
    expect(fitSize({ width: 2000, height: 1000 }, stage)).toEqual({ width: 400, height: 200 })
    expect(fitSize({ width: 0, height: 0 }, stage)).toEqual({ width: 0, height: 0 })
  })

  it('두 손가락을 두 배로 벌리면 배율 2, 가운데 아래 점은 그대로', () => {
    const v = pinchView(RESET, { x: -50, y: 100 }, { x: 50, y: 100 }, { x: -100, y: 100 }, { x: 100, y: 100 })
    expect(v.scale).toBe(2)
    // 가운데(0, 100) 아래 사진 점은 (0, 100) 이었고 지금도 화면 (0, 100) 에 있다
    expect(v.scale * 0 + v.x).toBe(0)
    expect(v.scale * 100 + v.y).toBe(100)
  })

  it('배율은 1~5 사이로 묶인다', () => {
    const big = pinchView(RESET, { x: -1, y: 0 }, { x: 1, y: 0 }, { x: -100, y: 0 }, { x: 100, y: 0 })
    expect(big.scale).toBe(MAX_SCALE)
    const small = pinchView({ scale: 2, x: 0, y: 0 }, { x: -100, y: 0 }, { x: 100, y: 0 }, { x: -10, y: 0 }, { x: 10, y: 0 })
    expect(small.scale).toBe(1)
  })

  it('맞춤 크기에서는 움직이지 않고, 확대하면 가장자리까지만 끌린다', () => {
    const fitted = fitSize({ width: 1000, height: 2000 }, stage)
    expect(clampView(panView(RESET, { x: 0, y: 0 }, { x: 80, y: 80 }), fitted, stage)).toEqual(RESET)
    const zoomed = clampView(panView({ scale: 2, x: 0, y: 0 }, { x: 0, y: 0 }, { x: 999, y: -999 }), fitted, stage)
    // 넓이 800 이 400 무대에 걸려 좌우 200, 높이 1600 이 800 무대에 걸려 위아래 400 까지
    expect(zoomed).toEqual({ scale: 2, x: 200, y: -400 })
  })

  it('두 번 누르면 누른 곳을 중심으로 확대하고, 다시 누르면 맞춤', () => {
    const v = doubleTapView(RESET, { x: 40, y: -20 })
    expect(v.scale).toBe(TAP_SCALE)
    expect(v.scale * 40 + v.x).toBeCloseTo(40)
    expect(v.scale * -20 + v.y).toBeCloseTo(-20)
    expect(doubleTapView(v, { x: 0, y: 0 })).toEqual(RESET)
  })
})
