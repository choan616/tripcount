// S3 일정 목록을 옆으로 밀어 앞날·다음 날로 넘긴다. 앞뒤 날 내용이 옆에 붙은 채 손가락을 따라 움직이고, 넘기면 옆 날이 제자리까지 미끄러져 들어온다 (D-91·92)
import { useEffect, useLayoutEffect, useRef } from 'react'
import { scrollUpAfterSwipe, swipeAxis, swipeOffset, swipeStep } from '../schedule/swipe.ts'

/** 화면 가장자리에서 시작한 밀기는 받지 않는다(안드로이드 뒤로 가기 동작과 겹치지 않게) */
const EDGE_PX = 12
const SLIDE_MS = 220
const BACK_MS = 180
/**
 * 이 안에서 시작한 손가락은 밀기로 보지 않는다 — 지도는 지도대로 움직이고, 입력칸은 글자 고르기를 한다.
 * 일정 줄 앞면·버튼은 밀면 수정·삭제가 나오므로(D-123) 날짜는 줄 바깥(제목·지도 줄·빈 곳·미배정)과
 * 줄 사이 구분선 둘레의 보이지 않는 띠(줄 li 의 ::before·::after, 손가락이 닿으면 대상이 li 자체, D-124)에서 민다
 */
const IGNORE = '.day-map-box, .drag-handle, .timeline-front, .swipe-actions, .day-tabs, input, textarea, select, [contenteditable]'

interface Options<K> {
  activeKey: K | null
  prevKey: K | null
  nextKey: K | null
  onChange: (key: K) => void
  /** 길게 눌러 끌기 중이면 true — 그동안은 밀기를 받지 않는다 */
  blocked: () => boolean
}

/**
 * areaRef 는 손가락을 받는 곳(목록 아래 빈 곳까지), trackRef 는 오늘 내용과 그 양옆에 붙은 앞뒤 날 내용을 담은 줄.
 * 밀고 있는 동안 trackRef 에 data-swiping 이 붙는다(옆 날 내용은 그때만 보이게 CSS 로 둔다).
 * 옆 날은 areaRef 폭(본문 좌우 여백 포함)만큼 떨어져 있어야 넘긴 뒤 제자리와 딱 맞는다.
 * areaRef 에는 CSS `touch-action: pan-y` 를 둬야 가로 움직임이 페이지로 온다
 */
export function useDaySwipe<K>(opts: Options<K>): {
  areaRef: React.RefObject<HTMLElement | null>
  trackRef: React.RefObject<HTMLElement | null>
  /** 붙은 머리(D-124). 여기서 밀어도 같은 밀기다 — 목록이 줄로 꽉 차도 늘 보이는 밀 자리. 칩 줄(.day-tabs)은 옆 스크롤이라 뺀다 */
  headRef: React.RefObject<HTMLElement | null>
} {
  const areaRef = useRef<HTMLElement | null>(null)
  const trackRef = useRef<HTMLElement | null>(null)
  const headRef = useRef<HTMLElement | null>(null)
  const live = useRef(opts)
  live.current = opts
  /** 옆 날이 제자리로 들어와 날짜를 바꾸는 중 */
  const committing = useRef(false)
  const busy = useRef(false)

  const reset = (): void => {
    const el = trackRef.current
    if (el !== null) {
      el.style.transition = ''
      el.style.transform = ''
      delete el.dataset.swiping
    }
    busy.current = false
  }

  // 내려 본 채로 넘기면 새 날이 중간부터 보인다. 그리기 전에 새 날 맨 위가 붙은 머리(D-110) 바로 아래 오게 올린다
  const showTop = (): void => {
    const area = areaRef.current
    const root = document.getElementById('root')
    if (area === null || root === null) return
    const pad = Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 0
    const up = scrollUpAfterSwipe(area.getBoundingClientRect().top, root.getBoundingClientRect().top + pad)
    if (up > 0) root.scrollTop -= up
  }

  useEffect(() => {
    const area = areaRef.current
    if (area === null) return
    let g: { id: number; x0: number; y0: number; axis: 'x' | 'y' | null; lastX: number; lastT: number; vel: number } | null = null
    let swallowClick = false
    const reduceMotion = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    const place = (x: number, ms: number): void => {
      const el = trackRef.current
      if (el === null) return
      el.style.transition = ms > 0 ? `transform ${ms}ms ease-out` : 'none'
      el.style.transform = `translate3d(${x}px, 0, 0)`
    }
    const back = (): void => {
      busy.current = true
      place(0, BACK_MS)
      window.setTimeout(reset, BACK_MS)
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
        if (g.axis === 'x') back()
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
        if (trackRef.current !== null) trackRef.current.dataset.swiping = ''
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
      if (step === 0 || key === null) {
        back()
        return
      }
      busy.current = true
      const commit = (): void => {
        committing.current = true
        onChange(key)
        // 날짜가 안 바뀌었으면(그사이 데이터가 바뀌는 등) 제자리로
        window.setTimeout(() => {
          if (committing.current) {
            committing.current = false
            reset()
          }
        }, 300)
      }
      if (reduceMotion()) {
        commit()
        return
      }
      place(-step * width, SLIDE_MS)
      window.setTimeout(commit, SLIDE_MS)
    }
    const onCancel = (e: PointerEvent): void => {
      if (g === null || e.pointerId !== g.id) return
      if (g.axis === 'x') back()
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

    const head = headRef.current
    area.addEventListener('pointerdown', onDown)
    head?.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    document.addEventListener('touchmove', onTouchMove, { passive: false })
    area.addEventListener('click', onClick, true)
    head?.addEventListener('click', onClick, true)
    return () => {
      area.removeEventListener('pointerdown', onDown)
      head?.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      document.removeEventListener('touchmove', onTouchMove)
      head?.removeEventListener('click', onClick, true)
      area.removeEventListener('click', onClick, true)
    }
  }, [])

  // 날짜가 바뀌어 옆 날이 오늘 자리에 그려지면, 그리기 전에 줄을 제자리(0)로 되돌린다. 옆 날이 있던 자리와 같아 끊김 없이 이어진다
  useLayoutEffect(() => {
    if (committing.current) {
      committing.current = false
      reset()
      showTop()
    } else if (busy.current) {
      // 미는 도중 칩을 누른 경우
      reset()
    }
  }, [opts.activeKey])

  return { areaRef, trackRef, headRef }
}
