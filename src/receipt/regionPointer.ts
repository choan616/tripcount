// S8 영역 지정의 드래그 점 계산 — 손가락에서 떨어진 점을 손가락이 움직인 만큼 옮기고, 두 점으로 사각형을 만든다 (F-24, D-76)
import type { Region } from '../ocr/engine.ts'

export interface Point {
  x: number
  y: number
}

export type Corner = 'start' | 'end'

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

/** 화면에서 움직인 px 만큼 사진 기준(0~1) 점을 옮긴다. size 는 지금 보이는(확대 반영) 사진 크기 */
export function movePoint(p: Point, dx: number, dy: number, size: { width: number; height: number }): Point {
  if (size.width === 0 || size.height === 0) return p
  return { x: clamp01(p.x + dx / size.width), y: clamp01(p.y + dy / size.height) }
}

/** 두 모서리 점을 잇는 사각형 */
export function rectFrom(a: Point, b: Point): Region {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
}

/** 너무 작은 사각형은 손이 스친 것으로 본다 */
export function isTooSmall(r: Region): boolean {
  return r.width < 0.02 || r.height < 0.005
}

/** 사진 기준 두 점 사이의 화면 거리(px). size 는 지금 보이는(확대 반영) 사진 크기 */
export function screenDistance(a: Point, b: Point, size: { width: number; height: number }): number {
  return Math.hypot((a.x - b.x) * size.width, (a.y - b.y) * size.height)
}

/** 손가락(사진 기준 점)에 화면에서 더 가까운 모서리 */
export function nearerCorner(finger: Point, start: Point, end: Point, size: { width: number; height: number }): Corner {
  return screenDistance(start, finger, size) <= screenDistance(end, finger, size) ? 'start' : 'end'
}
