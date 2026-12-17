// S3 일정 목록을 옆으로 밀어 앞날·다음 날로 넘긴다. 손가락을 따라 목록이 움직이고, 넘기면 밀려 나가고 새 날이 반대쪽에서 들어온다 (D-91)
import { useEffect, useLayoutEffect, useRef } from 'react'
import { swipeAxis, swipeOffset, swipeStep } from '../schedule/swipe.ts'

/** 화면 가장자리에서 시작한 밀기는 받지 않는다(시스템 동작과 겹치지 않게) */
const EDGE_PX = 12
const OUT_MS = 160
const IN_MS = 220
const BACK_MS = 180
/** 이 안에서 시작한 손가락은 밀기로 보지 않는다 — 지도는 지도대로 움직이고, 입력칸은 글자 고르기를 한다 */
const IGNORE = '.day-map-box, input, textarea, select, [contenteditable]'

interface Options<K> {
  activeKey: K | null
  prevKey: K | null
  nextKey: K | null
  onChange: (key: K) => void
  /** 길게 눌러 끌기 중이면 true — 그동안은 밀기를 받지 않는다 */
  blocked: () => boolean
}

/**
 * areaRef 는 손가락을 받는 곳(목록 아래 빈 곳까지), pageRef 는 움직일 날 하나의 내용.
 * areaRef 에는 CSS `touch-action: pan-y` 를 둬야 아이폰이 가로 움직임을 페이지에 넘겨준다
 */
export function useDaySwipe<K>(opts: Options<K>): {
  areaRef: React.RefObject<HTMLElement | null>
  pageRef: React.RefObject<HTMLElement | null>
} {
  const areaRef = useRef<HTMLElement | null>(null)
  const pageRef = useRef<HTMLElement | null>(null)
  const live = useRef(opts)
  live.current = opts
  /** 넘긴 뒤 새 날이 들어올 쪽(1 이면 오른쪽에서), 너비 */
  const entering = useRef<{ step: -1 | 1; width: number } | null>(null)
  const busy = useRef(false)

  useEffect(() => {
    const area = areaRef.current
    if (area === null) return
    let g: { id: number; x0: number; y0: number; axis: 'x' | 'y' | null; lastX: number; lastT: number; vel: number } | null = null
    let swallowClick = false
    const reduceMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    const place = (x: number, ms: number): void => {
      const el = pageRef.current
      if (el === null) return
      el.style.transition = ms > 0 ? `transform ${ms}ms ease-out` : 'none'
      el.style.transform = `translate3d(${x}px, 0, 0)`
    }
    const clear = (): void => {
      const el = pageRef.current
      if (el !== null) {
        el.style.transition = ''
        el.style.transform = ''
      }
      busy.current = false
    }

    const onDown = (e: PointerEvent): void => {
      swallowClick = false
      if (e.pointerType === 'mouse' || !e.isPrimary || busy.current || live.current.blocked()) return
      if (e.clientX < EDGE_PX || e.clientX > window.innerWidth - EDGE_PX) return
      if ((e.target as Element | null)?.closest(IGNORE) != null) return
      g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, axis: null, lastX: e.clientX, lastT: e.timeStamp, vel: 0 }
    }
    const onMove = (e: PointerEvent): void => {
      if (g === null || e.pointerId !== g.id) return
      if (live.current.blocked()) {
        if (g.axis === 'x') place(0, BACK_MS)
        g = null
        return
      }
      const dx = e.clientX - g.x0
      if (g.axis === null) {
        g.axis = swipeAxis(dx, e.clientY - g.y0)
        if (g.axis === 'y') {
          g = null // 세로 스크롤은 브라우저에 맡긴다
          return
        }
        if (g.axis === null) return
      }
      const dt = e.timeStamp - g.lastT
      if (dt > 0) g.vel = (e.clientX - g.lastX) / dt
      g.lastX = e.clientX
      g.lastT = e.timeStamp
      const { prevKey, nextKey } = live.current
      place(swipeOffset(dx, prevKey !== null, nextKey !== null), 0)
    }
    const onUp = (e: PointerEvent): void => {
      if (g === null || e.pointerId !== g.id) return
      const gesture = g
      g = null
      if (gesture.axis !== 'x') return
      swallowClick = true
      const { prevKey, nextKey, onChange } = live.current
      const width = area.clientWidth
      // 마지막 움직임에서 오래 멈췄다 떼면 튕긴 것으로 보지 않는다
      const vel = e.timeStamp - gesture.lastT > 100 ? 0 : gesture.vel
      const step = swipeStep(e.clientX - gesture.x0, vel, width, prevKey !== null, nextKey !== null)
      const key = step === 1 ? nextKey : step === -1 ? prevKey : null
      busy.current = true
      if (step === 0 || key === null) {
        place(0, BACK_MS)
        window.setTimeout(clear, BACK_MS)
        return
      }
      if (reduceMotion()) {
        clear()
        entering.current = { step, width: 0 }
        onChange(key)
        return
      }
      place(-step * width, OUT_MS)
      window.setTimeout(() => {
        entering.current = { step, width }
        onChange(key)
        // 날짜가 안 바뀌었으면(그사이 데이터가 바뀌는 등) 제자리로
        window.setTimeout(() => {
          if (entering.current !== null) {
            entering.current = null
            clear()
          }
        }, 300)
      }, OUT_MS)
    }
    const onCancel = (e: PointerEvent): void => {
      if (g === null || e.pointerId !== g.id) return
      if (g.axis === 'x') {
        busy.current = true
        place(0, BACK_MS)
        window.setTimeout(clear, BACK_MS)
      }
      g = null
    }
    // 가로로 밀고 있는 동안은 화면이 세로로 따라 움직이지 않게 한다(iOS 는 touchstart 전에 등록해야 막힌다)
    const onTouchMove = (e: TouchEvent): void => {
      if (g?.axis === 'x' && e.cancelable) e.preventDefault()
    }
    // 민 뒤 손을 뗀 자리의 링크·버튼이 눌리지 않게 한 번 삼킨다
    const onClick = (e: MouseEvent): void => {
      if (!swallowClick) return
      swallowClick = false
      e.preventDefault()
      e.stopPropagation()
    }

    area.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    document.addEventListener('touchmove', onTouchMove, { passive: false })
    area.addEventListener('click', onClick, true)
    return () => {
      area.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      document.removeEventListener('touchmove', onTouchMove)
      area.removeEventListener('click', onClick, true)
    }
  }, [])

  // 새 날이 그려진 뒤 그리기 전에 반대쪽 밖에 두었다가 제자리로 들인다
  useLayoutEffect(() => {
    const enter = entering.current
    if (enter === null) return
    entering.current = null
    const el = pageRef.current
    // 앞날 목록을 아래까지 내려 봤어도 새 날은 처음부터 보이게, 날짜 칩이 보이는 맨 위로
    const root = document.getElementById('root')
    if (el !== null && root !== null && el.getBoundingClientRect().top < 0) root.scrollTop = 0
    if (el === null || enter.width === 0) {
      busy.current = false
      return
    }
    el.style.transition = 'none'
    el.style.transform = `translate3d(${enter.step * enter.width}px, 0, 0)`
    void el.offsetWidth // 위치를 먼저 잡게 한다
    el.style.transition = `transform ${IN_MS}ms ease-out`
    el.style.transform = 'translate3d(0, 0, 0)'
    const t = window.setTimeout(() => {
      el.style.transition = ''
      el.style.transform = ''
      busy.current = false
    }, IN_MS)
    return () => {
      // 들어오는 사이 칩을 또 누르면 여기서 끝낸다
      window.clearTimeout(t)
      el.style.transition = ''
      el.style.transform = ''
      busy.current = false
    }
  }, [opts.activeKey])

  return { areaRef, pageRef }
}
