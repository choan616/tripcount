// 전처리 알고리즘 고정 — Otsu 임계값과 기울기 추정이 합성 이미지에서 맞는지 본다
import { describe, expect, it } from 'vitest'
import { binarize, estimateDeskewDeg, grayscale, otsuThreshold, stretchContrast } from './preprocess.ts'
import type { GrayImage } from './preprocess.ts'

/** RGBA 버퍼를 만든다. paint(x, y) 가 0~255 밝기를 돌려준다 */
function image(width: number, height: number, paint: (x: number, y: number) => number): GrayImage {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const v = paint(x, y)
      data[i] = v
      data[i + 1] = v
      data[i + 2] = v
      data[i + 3] = 255
    }
  }
  return { data, width, height }
}

/** 수평 글줄 더미. 기울기 deg 만큼 기울여 그린다 */
function textLines(width: number, height: number, deg: number): GrayImage {
  const slope = Math.tan((deg * Math.PI) / 180)
  return image(width, height, (x, y) => {
    const base = y - (x - width / 2) * slope
    const inLine = Math.floor(base / 10) % 2 === 0 && base >= 0 && base < height
    // 글줄은 왼쪽 80% 까지만 — 실제 영수증처럼 줄 끝이 들쭉날쭉해야 분산이 의미를 가진다
    return inLine && x < width * 0.8 ? 20 : 240
  })
}

describe('grayscale', () => {
  it('채널을 휘도 하나로 모은다', () => {
    const img = image(2, 1, (x) => (x === 0 ? 0 : 0))
    img.data[0] = 255 // R
    img.data[1] = 0
    img.data[2] = 0
    grayscale(img)
    // 0.299 × 255 = 76.2
    expect(img.data[0]).toBe(76)
    expect(img.data[1]).toBe(76)
    expect(img.data[2]).toBe(76)
  })
})

describe('otsuThreshold', () => {
  it('두 봉우리를 가르고 어두운 쪽을 포함한다', () => {
    const img = image(100, 100, (x) => (x < 50 ? 30 : 220))
    const t = otsuThreshold(img)
    // 같은 분할을 주는 t 가 30~219 로 여럿이고, 그 중 처음 값을 고른다
    expect(t).toBeGreaterThanOrEqual(30)
    expect(t).toBeLessThan(220)
  })

  it('이진화하면 어두운 쪽만 0 이 된다', () => {
    const img = image(100, 1, (x) => (x < 50 ? 30 : 220))
    binarize(img, otsuThreshold(img))
    expect(img.data[0]).toBe(0)
    expect(img.data[99 * 4]).toBe(255)
  })
})

describe('stretchContrast', () => {
  it('좁은 명암대를 0~255 로 넓힌다', () => {
    const img = image(100, 1, (x) => (x < 50 ? 100 : 140))
    stretchContrast(img)
    expect(img.data[0]).toBe(0)
    expect(img.data[99 * 4]).toBe(255)
  })
})

describe('estimateDeskewDeg', () => {
  it('기울지 않은 글줄은 0 도로 본다', () => {
    const img = textLines(400, 400, 0)
    expect(estimateDeskewDeg(img, otsuThreshold(img))).toBe(0)
  })

  it.each([-4, -1.5, 2, 5])('%s 도 기울여 그린 글줄은 그 반대 각도를 돌려준다', (deg) => {
    const img = textLines(400, 400, deg)
    const found = estimateDeskewDeg(img, otsuThreshold(img))
    // deg 만큼 기울여 그렸으면 -deg 만큼 돌려야 수평이 된다
    expect(found).toBeCloseTo(-deg, 0)
  })

  it('잉크가 없으면 0 을 돌려준다', () => {
    const img = image(50, 50, () => 255)
    expect(estimateDeskewDeg(img, 128)).toBe(0)
  })
})
