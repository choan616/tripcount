// 출발 전 여행 카드의 D-day 플립 숫자판 — 처음 뜰 때 자리마다 9에서 한 칸씩 내려오며 남은 날까지 센다 (D-98, D-99)
import { useEffect, useState } from 'react'

/** 한 칸 넘김 길이(위 반 접기 + 아래 반 펴기). screens.css 의 .flip-flap 애니메이션(반쪽 90ms)과 같게 */
export const STEP_MS = 180
/** 카드가 그려진 뒤 세기를 시작하기까지. 화면이 뜨자마자 세면 못 보고 지나간다 */
export const START_DELAY_MS = 350

/** 이 앱 실행에서 이미 세기를 보여 준 카드(여행 id:남은 날). 목록으로 돌아올 때마다 다시 세지 않는다 */
const shown = new Set<string>()

function reduceMotion(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
}

/** 처음 보이는 숫자. 이 실행에서 처음 보는 카드면 자리마다 9 에서 시작해 내려온다(D-33 → 99).
 *  움직임 줄이기·서버 렌더·이미 본 카드는 바로 남은 날을 보인다 */
export function startDigits(target: string, key: string, canAnimate: boolean): string {
  return !canAnimate || shown.has(key) ? target : '9'.repeat(target.length)
}

/** 한 칸 넘긴 숫자 — 자리마다 목표 숫자 쪽으로 1 씩. 다 닿으면 그대로 */
export function nextDigits(current: string, target: string): string {
  return target
    .split('')
    .map((digit, i) => {
      const now = Number(current[i] ?? digit)
      const goal = Number(digit)
      return String(now < goal ? now + 1 : now > goal ? now - 1 : now)
    })
    .join('')
}

/** 테스트용 — 이 실행에서 세기를 본 기록을 지운다 */
export function resetFlipMemory(): void {
  shown.clear()
}

function FlipTile({ from, to, accent = false }: { from: string; to: string; accent?: boolean }): React.JSX.Element {
  const flipping = from !== to
  return (
    <span className={accent ? 'flip-tile is-accent' : 'flip-tile'}>
      {/* 고정 반쪽: 위는 새 숫자, 아래는 넘김이 끝날 때까지 옛 숫자 */}
      <span className="flip-half flip-top">
        <span>{to}</span>
      </span>
      <span className="flip-half flip-bottom">
        <span>{flipping ? from : to}</span>
      </span>
      {flipping && (
        <>
          <span className="flip-half flip-top flip-flap flip-flap-top">
            <span>{from}</span>
          </span>
          <span className="flip-half flip-bottom flip-flap flip-flap-bottom">
            <span>{to}</span>
          </span>
        </>
      )}
    </span>
  )
}

interface CountState {
  prev: string
  cur: string
  step: number
}

/** 'D-33' 을 판으로 보인다. D 는 코럴 판, 숫자는 먹색 판. 읽기 프로그램에는 '출발까지 33일'로 읽힌다 */
export function FlipCountdown({ days, flipKey }: { days: number; flipKey: string }): React.JSX.Element {
  const to = String(days)
  const key = `${flipKey}:${days}`
  const [state, setState] = useState<CountState>(() => {
    const start = startDigits(to, key, reduceMotion())
    return { prev: start, cur: start, step: 0 }
  })
  // 남은 날 자리 수가 바뀌면(자정을 넘겨 10→9) 세지 않고 바로 보인다
  const fits = state.cur.length === to.length
  const prev = fits ? state.prev : to
  const cur = fits ? state.cur : to

  useEffect(() => {
    shown.add(key)
    if (prev === to && cur === to) return
    // 한 칸씩: 지금 숫자를 옛 숫자로 두고 다음 숫자로. 다 닿은 뒤 한 번 더 돌아 넘기는 반쪽을 뗀다
    const timer = setTimeout(
      () => setState((s) => (s.cur.length === to.length ? { prev: s.cur, cur: nextDigits(s.cur, to), step: s.step + 1 } : { prev: to, cur: to, step: s.step + 1 })),
      state.step === 0 ? START_DELAY_MS : STEP_MS,
    )
    return () => clearTimeout(timer)
  }, [key, prev, cur, to, state.step])

  return (
    <div className="flip-countdown num">
      <span className="visually-hidden">{`출발까지 ${days}일`}</span>
      <span className="flip-row" aria-hidden="true">
        <FlipTile from="D" to="D" accent />
        <span className="flip-dash">-</span>
        {to.split('').map((digit, i) => (
          // 칸마다 key 에 step 을 넣어 넘기는 반쪽 애니메이션을 처음부터 다시 돌린다
          <FlipTile key={`${i}-${state.step}`} from={prev[i]!} to={cur[i] ?? digit} />
        ))}
      </span>
    </div>
  )
}
