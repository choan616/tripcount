// S3 일정 줄을 왼쪽으로 밀어 수정·삭제 버튼을 여는 판단 — 따라갈 거리, 손을 뗄 때 열지 닫을지 (D-123)

/** 수정·삭제 버튼 둘을 합친 폭(px). 줄이 이만큼 왼쪽으로 물러나 열린다 */
export const ROW_ACTIONS_PX = 144
/** 다 열린 뒤 더 밀 때 따라오는 비율 */
const OVER_RESIST = 0.3
/** 짧게 튕겨도 열고 닫는 빠르기(px/ms)와 그때의 최소 거리 */
const FLICK_SPEED = 0.4
const FLICK_MIN_PX = 20

/**
 * 줄이 따라갈 자리(0 이 닫힘, -width 가 열림). base 는 밀기 시작할 때 자리(열려 있었으면 -width), dx 는 손가락 움직임.
 * 오른쪽(닫힘보다 더)으로는 가지 않고, 다 열린 뒤 왼쪽으로 더 밀면 덜 따라온다
 */
export function rowSwipeOffset(base: number, dx: number, width: number): number {
  const x = base + dx
  if (x > 0) return 0
  if (x < -width) return -width + (x + width) * OVER_RESIST
  return x
}

/** 손을 뗄 때 열어 둘지. velocity 는 마지막 움직임의 빠르기(px/ms, 오른쪽이 +) */
export function rowSwipeOpen(base: number, dx: number, velocity: number, width: number): boolean {
  if (Math.abs(dx) > FLICK_MIN_PX && Math.abs(velocity) > FLICK_SPEED && Math.sign(velocity) === Math.sign(dx)) return velocity < 0
  return rowSwipeOffset(base, dx, width) < -width / 2
}
