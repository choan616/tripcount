// S3 일정 목록을 옆으로 밀어 날짜를 넘기는 판단 — 방향 잠그기, 끝에서의 저항, 넘길지 말지, 옆 칩 찾기 (D-91)
import type { DayTab, DayTabKey } from './days.ts'

/** 이만큼 움직이기 전에는 방향을 정하지 않는다 */
export const LOCK_PX = 10
/** 가로가 세로의 이 배수를 넘어야 가로 밀기로 본다(약 40도 안쪽) */
const AXIS_RATIO = 1.2
/** 화면 폭의 이 비율 넘게 밀면 넘긴다 */
const COMMIT_RATIO = 0.25
/** 짧게 튕겨도 넘기는 빠르기(px/ms)와 그때의 최소 거리 */
const FLICK_SPEED = 0.4
const FLICK_MIN_PX = 30
/** 첫날·끝날에서 더 밀 때 따라오는 비율 */
const EDGE_RESIST = 0.3

/** 처음 움직임으로 가로·세로를 정한다. 아직 짧으면 null */
export function swipeAxis(dx: number, dy: number): 'x' | 'y' | null {
  if (Math.hypot(dx, dy) < LOCK_PX) return null
  return Math.abs(dx) > Math.abs(dy) * AXIS_RATIO ? 'x' : 'y'
}

/** 손가락이 dx 만큼 움직였을 때 목록이 따라갈 거리. 넘길 날이 없는 쪽은 덜 따라온다 */
export function swipeOffset(dx: number, canPrev: boolean, canNext: boolean): number {
  if ((dx > 0 && !canPrev) || (dx < 0 && !canNext)) return dx * EDGE_RESIST
  return dx
}

/**
 * 손을 뗄 때 넘길 쪽. 1 은 다음 날(왼쪽으로 밀기), -1 은 앞날(오른쪽으로 밀기), 0 은 제자리.
 * velocity 는 마지막 움직임의 빠르기(px/ms, 오른쪽이 +)
 */
export function swipeStep(dx: number, velocity: number, width: number, canPrev: boolean, canNext: boolean): -1 | 0 | 1 {
  const far = Math.abs(dx) > width * COMMIT_RATIO
  const flick = Math.abs(dx) > FLICK_MIN_PX && Math.abs(velocity) > FLICK_SPEED && Math.sign(velocity) === Math.sign(dx)
  if (!far && !flick) return 0
  if (dx < 0) return canNext ? 1 : 0
  return canPrev ? -1 : 0
}

/** 칩 순서에서 step 만큼 옆 칩. 없으면 null */
export function neighborTabKey(tabs: readonly DayTab[], key: DayTabKey | null, step: -1 | 1): DayTabKey | null {
  const i = tabs.findIndex((t) => t.key === key)
  if (i < 0) return null
  return tabs[i + step]?.key ?? null
}

/**
 * 날짜를 넘긴 뒤 스크롤을 얼마나 올릴지. 새 날 내용 맨 위(contentTop)가 붙은 머리 아래(viewTop, 스크롤 상자 위 + 머리 높이)보다
 * 위로 올라가 있으면 그 차이만큼 올린다. 이미 보이면 0 — 아래로 내리지는 않는다
 */
export function scrollUpAfterSwipe(contentTop: number, viewTop: number): number {
  return contentTop < viewTop - 1 ? Math.round(viewTop - contentTop) : 0
}
