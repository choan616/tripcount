// 가로 일정 카드의 손가락 처리(D-153) — 옆으로 밀면 카드를 넘기고, 위아래로 밀면 뒷면 긴 글을 굴린다.
// 세로로 든 폰에서는 화면을 90도 돌려 그리므로(ROTATED_QUERY) 손가락 움직임도 같은 만큼 돌려서 본다
import { useEffect, useRef } from 'react'
import { swipeAxis, swipeOffset, swipeStep } from '../schedule/swipe.ts'

/** 이 조건일 때 screens.css 의 .deck-stage 가 시계 방향 90도로 돌려 그린다. 두 곳이 같아야 한다 */
export const ROTATED_QUERY = '(orientation: portrait) and (max-width: 600px)'

/** 화면에서 (dx, dy) 만큼 움직인 손가락을 카드 기준으로. 돌려 그렸으면 카드의 오른쪽은 화면 아래, 카드의 아래는 화면 왼쪽이다 */
export function toCardDelta(dx: number, dy: number, rotated: boolean): { x: number; y: number } {
  return rotated ? { x: dy, y: 0 - dx } : { x: dx, y: dy }
}

interface Options {
  canPrev: boolean
  canNext: boolean
  onStep: (step: -1 | 1) => void
}

/** ref 는 카드 줄. 미는 동안 data-dragging 과 --deck-dx(px)를 준다. CSS touch-action: none 이어야 한다 */
export function useDeckSwipe(opts: Options): React.RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null)
  const live = useRef(opts)
  live.current = opts

  useEffect(() => {
    const el = ref.current
    if (el === null) return
    let g: { id: number; x0: number; y0: number; rotated: boolean; axis: 'x' | 'y' | null; x: number; t: number; vel: number; scroller: HTMLElement | null; scroll0: number } | null = null
    let swallowClick = false

    const settle = (): void => {
      delete el.dataset.dragging
      el.style.removeProperty('--deck-dx')
    }
    const onDown = (e: PointerEvent): void => {
      swallowClick = false
      if (!e.isPrimary || g !== null) return
      const scroller = (e.target as Element | null)?.closest<HTMLElement>('.deck-back-body') ?? null
      g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, rotated: window.matchMedia(ROTATED_QUERY).matches, axis: null, x: 0, t: e.timeStamp, vel: 0, scroller, scroll0: scroller?.scrollTop ?? 0 }
    }
    const onMove = (e: PointerEvent): void => {
      if (g === null || e.pointerId !== g.id) return
      const { x, y } = toCardDelta(e.clientX - g.x0, e.clientY - g.y0, g.rotated)
      g.axis ??= swipeAxis(x, y)
      if (g.axis === null) return
      if (g.axis === 'y') {
        if (g.scroller !== null) g.scroller.scrollTop = g.scroll0 - y
        return
      }
      const dt = e.timeStamp - g.t
      if (dt > 0) g.vel = (x - g.x) / dt
      g.x = x
      g.t = e.timeStamp
      el.dataset.dragging = ''
      el.style.setProperty('--deck-dx', `${swipeOffset(x, live.current.canPrev, live.current.canNext)}px`)
    }
    const onUp = (e: PointerEvent): void => {
      if (g === null || e.pointerId !== g.id) return
      const { axis, x, t, vel } = g
      g = null
      if (axis === null) return
      swallowClick = true
      if (axis === 'y') return
      const { canPrev, canNext, onStep } = live.current
      // 멈췄다 떼면 튕긴 것으로 보지 않는다
      const step = swipeStep(x, e.timeStamp - t > 100 ? 0 : vel, el.clientWidth, canPrev, canNext)
      settle()
      if (step !== 0) onStep(step)
    }
    const onCancel = (e: PointerEvent): void => {
      if (g === null || e.pointerId !== g.id) return
      g = null
      settle()
    }
    // 민 뒤 손을 뗀 자리에서 카드가 뒤집히지 않게 한 번 삼킨다
    const onClick = (e: MouseEvent): void => {
      if (!swallowClick) return
      swallowClick = false
      e.preventDefault()
      e.stopPropagation()
    }
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    el.addEventListener('click', onClick, true)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      el.removeEventListener('click', onClick, true)
    }
  }, [])
  return ref
}
