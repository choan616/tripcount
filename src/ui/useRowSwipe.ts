// S3 일정 줄을 왼쪽으로 밀면 줄이 물러나며 뒤에 있던 수정·삭제 버튼이 보인다. 한 번에 한 줄만 열린다 (D-123)
import { useEffect, useRef, useState } from 'react'
import { rowSwipeOffset, rowSwipeOpen } from '../schedule/rowSwipe.ts'
import { swipeAxis } from '../schedule/swipe.ts'

interface Gesture {
  id: string
  pointerId: number
  x0: number
  y0: number
  axis: 'x' | 'y' | null
  base: number
  lastX: number
  lastT: number
  vel: number
  el: HTMLElement
}

/**
 * bind(id) 는 줄 앞면(물러나는 부분)에 붙인다. 줄 바깥 요소에는 `data-swipe-id` 로 같은 id 를 달아 둬야
 * 열린 줄 안(버튼 포함)을 누를 때 닫히지 않는다. 열린 앞면에는 data-open 이 붙는다 — 자리는 CSS 가 옮긴다.
 * 앞면에는 CSS `touch-action: pan-y` 가 걸려 있어야(조상에서 물려받아도 됨) 가로 움직임이 페이지로 온다
 */
export function useRowSwipe(opts: { width: number; blocked: () => boolean }): {
  openId: string | null
  setOpenId: (id: string | null) => void
  bind: (id: string) => React.HTMLAttributes<HTMLElement> & { 'data-open'?: boolean }
} {
  const [openId, setOpenId] = useState<string | null>(null)
  const openRef = useRef(openId)
  openRef.current = openId
  const live = useRef(opts)
  live.current = opts
  const gesture = useRef<Gesture | null>(null)
  const swallowClick = useRef(false)

  // 열린 줄 밖을 누르면 닫는다(다른 줄을 밀기 시작할 때도)
  useEffect(() => {
    if (openId === null) return
    const onDown = (e: PointerEvent): void => {
      const row = (e.target as Element | null)?.closest('[data-swipe-id]')
      if (row?.getAttribute('data-swipe-id') !== openId) setOpenId(null)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [openId])

  // 가로로 미는 동안은 화면이 세로로 따라 움직이지 않게 한다(iOS 는 touchstart 전에 등록해야 막힌다)
  useEffect(() => {
    const block = (e: TouchEvent): void => {
      if (gesture.current?.axis === 'x') e.preventDefault()
    }
    document.addEventListener('touchmove', block, { passive: false })
    return () => document.removeEventListener('touchmove', block)
  }, [])

  const release = (g: Gesture): void => {
    g.el.style.transition = ''
    g.el.style.transform = ''
  }

  function bind(id: string): React.HTMLAttributes<HTMLElement> & { 'data-open'?: boolean } {
    return {
      onPointerDown: (e) => {
        swallowClick.current = false
        gesture.current = null
        if (!e.isPrimary || e.button !== 0 || live.current.blocked()) return
        gesture.current = {
          id,
          pointerId: e.pointerId,
          x0: e.clientX,
          y0: e.clientY,
          axis: null,
          base: openRef.current === id ? -live.current.width : 0,
          lastX: e.clientX,
          lastT: e.timeStamp,
          vel: 0,
          el: e.currentTarget,
        }
      },
      onPointerMove: (e) => {
        const g = gesture.current
        if (g === null || e.pointerId !== g.pointerId) return
        if (live.current.blocked()) {
          // 길게 눌러 끌기가 시작됐다
          release(g)
          gesture.current = null
          return
        }
        const dx = e.clientX - g.x0
        if (g.axis === null) {
          g.axis = swipeAxis(dx, e.clientY - g.y0)
          if (g.axis === 'y') {
            gesture.current = null // 세로 스크롤은 브라우저에 맡긴다
            return
          }
          if (g.axis === null) return
          try {
            g.el.setPointerCapture(g.pointerId)
          } catch {
            // 이미 손을 뗀 포인터
          }
        }
        const dt = e.timeStamp - g.lastT
        if (dt > 0) g.vel = (e.clientX - g.lastX) / dt
        g.lastX = e.clientX
        g.lastT = e.timeStamp
        g.el.style.transition = 'none'
        g.el.style.transform = `translate3d(${rowSwipeOffset(g.base, dx, live.current.width)}px, 0, 0)`
      },
      onPointerUp: (e) => {
        const g = gesture.current
        if (g === null || e.pointerId !== g.pointerId) return
        gesture.current = null
        if (g.axis !== 'x') {
          // 열린 줄 앞면을 누르면 닫기만 한다(지도·편집으로 가지 않는다)
          if (g.axis === null && openRef.current === id) {
            swallowClick.current = true
            setOpenId(null)
          }
          return
        }
        swallowClick.current = true
        release(g)
        // 마지막 움직임에서 오래 멈췄다 떼면 튕긴 것으로 보지 않는다
        const vel = e.timeStamp - g.lastT > 100 ? 0 : g.vel
        setOpenId(rowSwipeOpen(g.base, e.clientX - g.x0, vel, live.current.width) ? id : null)
      },
      onPointerCancel: (e) => {
        const g = gesture.current
        if (g === null || e.pointerId !== g.pointerId) return
        gesture.current = null
        release(g)
      },
      onClickCapture: (e) => {
        if (swallowClick.current) {
          swallowClick.current = false
          e.preventDefault()
          e.stopPropagation()
        }
      },
      'data-open': openId === id ? true : undefined,
    } as React.HTMLAttributes<HTMLElement> & { 'data-open'?: boolean }
  }

  return { openId, setOpenId, bind }
}
