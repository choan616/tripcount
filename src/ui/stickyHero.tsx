// 스크롤해도 화면 위에 붙는 머리 — 붙은 머리 높이를 #root 스크롤 여백으로 알리고, 큰 머리 화면엔 제목 줄만 남는 얇은 줄을 띄운다 (D-110)
import { useEffect, useRef, useState } from 'react'

/** 붙어 있는 머리(el)의 높이를 #root 의 --sticky-h 로 둔다. scroll-padding-top 이 이 값을 써서
 *  scrollIntoView·입력칸 초점 이동이 머리 밑에 숨지 않고 그 아래에 멈춘다 */
export function useStickyPad(ref: React.RefObject<HTMLElement | null>, active = true): void {
  useEffect(() => {
    const el = ref.current
    const root = document.getElementById('root')
    if (!active || el === null || root === null) return
    const set = (): void => root.style.setProperty('--sticky-h', `${Math.round(el.getBoundingClientRect().height)}px`)
    set()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set)
    ro?.observe(el)
    return () => {
      ro?.disconnect()
      root.style.removeProperty('--sticky-h')
    }
  }, [ref, active])
}

/** 머리 안 제목 줄(.hero-bar)이 얇은 줄의 제목 줄 자리보다 위로 올라갔는가 */
export function miniShown(heroBarBottom: number, miniBarBottom: number): boolean {
  return heroBarBottom < miniBarBottom - 1
}

/**
 * 큰 머리(합계·금액이 든 머리) 화면의 얇은 붙는 줄. 머리 바로 앞에 둔다.
 * 머리는 그대로 스크롤되어 올라가고, 머리 안 제목 줄이 이 줄의 제목 줄 자리를 지나면 같은 제목 줄을 가진 이 줄이 나타난다.
 * 큰 머리를 통째로 붙이면 내용 칸이 너무 좁아지고, 머리 높이를 줄였다 늘였다 하면 내용이 튄다.
 * 높이 0 인 sticky 상자 안에 얹어 #root 폭(스크롤 막대 안쪽)에 맞춘다
 */
export function HeroMini({
  heroRef,
  className,
  children,
}: {
  heroRef: React.RefObject<HTMLElement | null>
  /** 머리와 같은 배경(그림·밤 판)을 쓰도록 머리의 hero-art 클래스들 */
  className: string
  children: React.ReactNode
}): React.JSX.Element {
  const miniRef = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)
  // 얇은 줄의 그림을 머리 높이 상자에 깔아 머리 맨 위 띠와 똑같이 보이게 한다. 그래서 줄이 나타나도 그림이 튀지 않고
  // 머리 그림이 줄 밑으로 미끄러져 들어가는 것처럼 보인다
  const [heroH, setHeroH] = useState(0)
  useEffect(() => {
    const hero = heroRef.current
    if (hero === null) return
    const set = (): void => setHeroH(Math.round(hero.getBoundingClientRect().height))
    set()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set)
    ro?.observe(hero)
    return () => ro?.disconnect()
  }, [heroRef])
  useEffect(() => {
    const root = document.getElementById('root')
    const hero = heroRef.current
    const mini = miniRef.current
    if (root === null || hero === null || mini === null) return
    let frame = 0
    const check = (): void => {
      frame = 0
      const heroBar = hero.querySelector('.hero-bar')
      const miniBar = mini.querySelector('.hero-bar')
      if (heroBar === null || miniBar === null) return
      setShown(miniShown(heroBar.getBoundingClientRect().bottom, miniBar.getBoundingClientRect().bottom))
    }
    const onScroll = (): void => {
      if (frame === 0) frame = requestAnimationFrame(check)
    }
    check()
    root.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      if (frame !== 0) cancelAnimationFrame(frame)
      root.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [heroRef])
  useStickyPad(miniRef)
  return (
    <div className="hero-mini-wrap">
      <div
        ref={miniRef}
        className={`hero hero-mini ${className}${shown ? ' is-shown' : ''}`.trim()}
        style={{ '--hero-h': `${heroH}px` } as React.CSSProperties}
        inert={!shown}
        aria-hidden={!shown}
      >
        {className !== '' && <div className={`hero hero-mini-art ${className}`} aria-hidden="true" />}
        {children}
      </div>
    </div>
  )
}

/** 제목 줄(과 날짜 칩)뿐인 머리 — 통째로 화면 위에 붙인다 */
export function PinnedHero({
  className,
  children,
  outerRef,
}: {
  className: string
  children: React.ReactNode
  /** 머리 요소가 필요한 쪽(일정 머리에서 밀어 날짜 넘기기, D-124)에 같은 요소를 넘긴다 */
  outerRef?: React.RefObject<HTMLElement | null>
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  useStickyPad(ref)
  const setRef = (el: HTMLDivElement | null): void => {
    ref.current = el
    if (outerRef !== undefined) outerRef.current = el
  }
  return (
    <div ref={setRef} className={`${className} hero-pinned`.trim()}>
      {children}
    </div>
  )
}

/** 합계·금액이 든 큰 머리 — 머리는 스크롤되어 올라가고 bar(머리 안 제목 줄과 같은 것)만 얇은 줄로 위에 남는다 */
export function TallHero({
  className,
  artClass,
  bar,
  children,
}: {
  className: string
  /** 얇은 줄에도 같은 그림을 깔도록 머리의 hero-art 클래스들 */
  artClass: string
  bar: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  const heroRef = useRef<HTMLDivElement>(null)
  return (
    <>
      <HeroMini heroRef={heroRef} className={artClass}>
        {bar}
      </HeroMini>
      <div ref={heroRef} className={className}>
        {children}
      </div>
    </>
  )
}
