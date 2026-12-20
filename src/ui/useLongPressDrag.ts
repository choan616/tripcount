// 길게 눌러 끌어 놓기 — S3 미배정 지출을 일정 카드 위에 놓는다. 누르는 동안 움직이면 스크롤로 보고, 0.5초 버티면 끌기로 바꾼다 (F-04).
// 손잡이(bindHandle)는 누르자마자 끌기다 (D-121)
import { useEffect, useRef, useState } from 'react'
import { haptic } from './haptic.ts'

const HOLD_MS = 500
const SLOP_PX = 8

export interface DragState<T> {
  item: T
  x: number
  y: number
  /** 지금 손가락 아래의 놓을 자리(data-drop-id) */
  over: string | null
}

/**
 * 놓을 자리는 `data-drop-id` 속성으로 표시한다. 놓을 자리 밖에서 떼도 onDrop 을 부른다(targetId null) — 손가락 높이로 자리를 정하는 쪽이 쓴다. 끌기가 시작되면 문서의 touchmove 를 막아 화면이 따라 스크롤되지 않게 하고,
 * 끌고 난 직후의 click(링크 이동)은 한 번 삼킨다
 */
export function useLongPressDrag<T>(
  onDrop: (item: T, targetId: string | null, point: { x: number; y: number }) => void,
  /** 손가락 아래 요소 대신 놓을 자리를 고르는 함수. null 이면 손가락 아래 data-drop-id 를 쓴다 (D-122) */
  resolveTarget?: (x: number, y: number) => string | null,
): {
  drag: DragState<T> | null
  bind: (item: T) => React.HTMLAttributes<HTMLElement> & { 'data-dragging'?: boolean }
  bindHandle: (item: T) => React.HTMLAttributes<HTMLElement>
} {
  const [drag, setDrag] = useState<DragState<T> | null>(null)
  const dragRef = useRef<DragState<T> | null>(null)
  const press = useRef<{ item: T; x: number; y: number; timer: number; pointerId: number } | null>(null)
  const swallowClick = useRef(false)
  const dropRef = useRef(onDrop)
  dropRef.current = onDrop
  const resolveRef = useRef(resolveTarget)
  resolveRef.current = resolveTarget

  const set = (next: DragState<T> | null): void => {
    dragRef.current = next
    setDrag(next)
  }

  useEffect(() => {
    // touchstart 이전에 등록해 둬야 iOS 에서 막을 수 있다. 끌 때만 막는다
    const block = (e: TouchEvent): void => {
      if (dragRef.current !== null) e.preventDefault()
    }
    document.addEventListener('touchmove', block, { passive: false })
    return () => document.removeEventListener('touchmove', block)
  }, [])

  function cancelPress(): void {
    if (press.current !== null) window.clearTimeout(press.current.timer)
    press.current = null
  }

  function targetAt(x: number, y: number): string | null {
    const resolved = resolveRef.current?.(x, y)
    if (resolved != null) return resolved
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-id]')
    return el?.dataset.dropId ?? null
  }

  function moveTo(e: React.PointerEvent): void {
    const d = dragRef.current
    if (d !== null) set({ ...d, x: e.clientX, y: e.clientY, over: targetAt(e.clientX, e.clientY) })
  }

  function drop(e: React.PointerEvent): void {
    const d = dragRef.current
    if (d === null) return
    swallowClick.current = true
    set(null)
    haptic(10)
    dropRef.current(d.item, targetAt(e.clientX, e.clientY), { x: e.clientX, y: e.clientY })
  }

  /**
   * 손잡이 — 누르자마자 끌기를 시작한다(길게 누를 필요 없음). 손잡이는 CSS touch-action: none 이라 브라우저 스크롤이 끼지 않는다.
   * 줄(bind)에도 같은 손가락 이벤트가 올라가면 길게 누르기 타이머·놓기가 한 번 더 돌므로 손잡이에서 멈춘다
   */
  function bindHandle(item: T): React.HTMLAttributes<HTMLElement> {
    return {
      onPointerDown: (e) => {
        e.stopPropagation()
        if (e.button !== 0) return
        cancelPress()
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          // 이미 손을 뗀 포인터
        }
        haptic(10)
        set({ item, x: e.clientX, y: e.clientY, over: targetAt(e.clientX, e.clientY) })
      },
      onPointerMove: (e) => {
        e.stopPropagation()
        moveTo(e)
      },
      onPointerUp: (e) => {
        e.stopPropagation()
        drop(e)
      },
      onPointerCancel: (e) => {
        e.stopPropagation()
        if (dragRef.current !== null) swallowClick.current = true
        set(null)
      },
      onContextMenu: (e) => e.preventDefault(),
    }
  }

  function bind(item: T): React.HTMLAttributes<HTMLElement> & { 'data-dragging'?: boolean } {
    return {
      onPointerDown: (e) => {
        if (e.button !== 0) return
        cancelPress()
        const { clientX: x, clientY: y, pointerId } = e
        const el = e.currentTarget
        const timer = window.setTimeout(() => {
          press.current = null
          try {
            el.setPointerCapture(pointerId)
          } catch {
            // 이미 손을 뗀 포인터
          }
          haptic(10)
          set({ item, x, y, over: targetAt(x, y) })
        }, HOLD_MS)
        press.current = { item, x, y, timer, pointerId }
      },
      onPointerMove: (e) => {
        const p = press.current
        if (p !== null && Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP_PX) cancelPress()
        moveTo(e)
      },
      onPointerUp: (e) => {
        cancelPress()
        drop(e)
      },
      onPointerCancel: () => {
        cancelPress()
        if (dragRef.current !== null) swallowClick.current = true
        set(null)
      },
      onClickCapture: (e) => {
        if (swallowClick.current) {
          swallowClick.current = false
          e.preventDefault()
          e.stopPropagation()
        }
      },
      onContextMenu: (e) => e.preventDefault(),
      'data-dragging': drag !== null && drag.item === item ? true : undefined,
    } as React.HTMLAttributes<HTMLElement> & { 'data-dragging'?: boolean }
  }

  return { drag, bind, bindHandle }
}
