// 일정을 끌어 날짜 칩에 놓기(D-121·122) — 손가락이 붙은 머리 안에 있으면 가장 가까운 날짜 칩을 놓을 자리로 고른다
/** 날짜 칩의 놓을 자리 id 앞머리 — 일정 id 와 겹치지 않게 */
export const DAY_DROP = 'day:'

export interface ChipBox {
  id: string
  left: number
  right: number
}

/**
 * 손가락 x 에서 가장 가까운 칩 id. 칩 안이면 그 칩, 아니면 가운데가 가장 가까운 칩.
 * 화면 밖으로 밀려난 칩(viewWidth 밖)은 고르지 않는다. 칩이 없으면 null
 */
export function nearestChip(chips: readonly ChipBox[], x: number, viewWidth: number): string | null {
  let best: string | null = null
  let bestDist = Number.POSITIVE_INFINITY
  for (const c of chips) {
    if (c.right <= 0 || c.left >= viewWidth) continue
    const dist = x >= c.left && x <= c.right ? 0 : Math.abs(x - (c.left + c.right) / 2)
    if (dist < bestDist) {
      bestDist = dist
      best = c.id
    }
  }
  return best
}
