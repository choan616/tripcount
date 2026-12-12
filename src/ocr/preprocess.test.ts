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

/**
 * 앱 크기(긴 변 1600px) 영수증 흉내. 글자는 폭 1px 세로획을 8px 간격으로 세운 것이라
 * 표본 칸(stride 4)보다 가늘다 — 칸마다 한 점만 찍으면 글줄이 띄엄띄엄 잡히는 경우다.
 * 영수증을 deg 만큼 돌려 찍은 것처럼 그린다
 */
function thinReceipt(width: number, height: number, deg: number): GrayImage {
  const rad = (deg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return image(width, height, (x, y) => {
    const u = x - width / 2
    const v = y - height / 2
    const px = u * cos + v * sin + width / 2
    const py = -u * sin + v * cos + height / 2
    const line = Math.floor(py / 34)
    const ly = py - line * 34
    if (line < 1 || ly > 20) return 240
    // 줄 길이는 들쭉날쭉하게
    if (px < 40 || px > width * (0.45 + (0.04 * ((line * 37) % 10)))) return 240
    const gx = px % 8
    const glyph = Math.floor(px / 8)
    if (gx < 1) return 20
    if (gx < 5.6 && (ly < 1 || (Math.abs(ly - 10) < 0.5 && glyph % 3 !== 0) || ly > 19)) return 20
    return 240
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

  it.each([-6, -3, 4, 6])('앱 크기(700×1600)에서 가는 획 글줄도 %s 도를 0.5° 안으로 잡는다', (deg) => {
    // 칸마다 한 점만 찍던 때는 6° → 3.5° 처럼 크게 덜 돌았다. 박스 평균으로 고쳤다
    const img = thinReceipt(700, 1600, deg)
    const found = estimateDeskewDeg(img, otsuThreshold(img))
    expect(Math.abs(found + deg)).toBeLessThanOrEqual(0.5)
  })

  it('잉크가 없으면 0 을 돌려준다', () => {
    const img = image(50, 50, () => 255)
    expect(estimateDeskewDeg(img, 128)).toBe(0)
  })
})
