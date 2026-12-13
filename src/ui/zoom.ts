// 사진 크게 보기의 확대·이동 셈 — 손가락 위치로 배율과 이동을 정하는 순수 함수. 좌표는 무대 가운데를 0 으로 둔다
export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
/** 화면 위치 = scale × 사진 위치 + (x, y). 사진은 scale 1 에서 무대에 맞춰 들어간다 */
export type View = { scale: number; x: number; y: number }

export const MIN_SCALE = 1
export const MAX_SCALE = 5
/** 두 번 눌렀을 때 배율 */
export const TAP_SCALE = 2.5

export const RESET: View = { scale: 1, x: 0, y: 0 }

/** 사진이 무대에 맞춰 들어간 크기(object-fit: contain 과 같다) */
export function fitSize(natural: Size, stage: Size): Size {
  if (natural.width <= 0 || natural.height <= 0) return { width: 0, height: 0 }
  const k = Math.min(stage.width / natural.width, stage.height / natural.height)
  return { width: natural.width * k, height: natural.height * k }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

/** 배율을 범위 안에 두고, 사진 가장자리가 무대 안쪽으로 들어와 빈 곳이 생기지 않게 이동을 막는다 */
export function clampView(view: View, fitted: Size, stage: Size): View {
  const scale = clamp(view.scale, MIN_SCALE, MAX_SCALE)
  const maxX = Math.max(0, (fitted.width * scale - stage.width) / 2)
  const maxY = Math.max(0, (fitted.height * scale - stage.height) / 2)
  return { scale, x: clamp(view.x, -maxX, maxX), y: clamp(view.y, -maxY, maxY) }
}

/** 두 손가락: 처음 두 점(a0, b0)에서 지금 두 점(a1, b1)으로. 처음 가운데 아래 있던 곳이 지금 가운데로 따라온다 */
export function pinchView(start: View, a0: Point, b0: Point, a1: Point, b1: Point): View {
  const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y)
  const d1 = Math.hypot(b1.x - a1.x, b1.y - a1.y)
  const scale = clamp(d0 === 0 ? start.scale : (start.scale * d1) / d0, MIN_SCALE, MAX_SCALE)
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }
  const m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 }
  const px = (m0.x - start.x) / start.scale
  const py = (m0.y - start.y) / start.scale
  return { scale, x: m1.x - scale * px, y: m1.y - scale * py }
}

/** 한 손가락으로 끌기 */
export function panView(start: View, from: Point, to: Point): View {
  return { ...start, x: start.x + to.x - from.x, y: start.y + to.y - from.y }
}

/** 두 번 누르기: 맞춤이면 누른 곳을 중심으로 TAP_SCALE 배, 확대돼 있으면 맞춤으로 */
export function doubleTapView(view: View, at: Point): View {
  if (view.scale > MIN_SCALE + 0.01) return RESET
  const px = (at.x - view.x) / view.scale
  const py = (at.y - view.y) / view.scale
  return { scale: TAP_SCALE, x: at.x - TAP_SCALE * px, y: at.y - TAP_SCALE * py }
}
