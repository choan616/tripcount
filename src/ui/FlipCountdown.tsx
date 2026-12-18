// 출발 전 여행 카드의 D-day 플립 숫자판 — 처음 뜰 때 남은 날보다 10 많은 숫자에서 하루씩 내려오며 센다 (D-98, D-99)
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

/** 처음 셀 때 남은 날보다 얼마나 위에서 시작하는지 */
export const COUNT_FROM_ABOVE = 10

/** 처음 보이는 숫자. 이 실행에서 처음 보는 카드면 남은 날 + 10 에서 시작한다(D-33 → 43).
 *  판 수가 바뀌지 않게 같은 자리 수의 가장 큰 수에서 멈춘다(D-5 → 9, D-95 → 99).
 *  서버 렌더·이미 본 카드는 바로 남은 날을 보인다. 움직임 줄이기여도 센다(판을 넘기지 않고 숫자만 바뀜) */
export function startValue(days: number, key: string, canCount: boolean): number {
  if (!canCount || shown.has(key)) return days
  return Math.min(days + COUNT_FROM_ABOVE, 10 ** String(days).length - 1)
}

/** 카드가 처음 그려질 때의 숫자. 브라우저에서는 센다(남은 날 + 10), 서버 렌더에서는 바로 남은 날.
 *  760d7d5 는 여기에 '움직임 줄이기 켜짐'을 넘겨, 보통 기기에서 세기가 꺼져 있었다 */
export function firstValue(days: number, key: string): number {
  return startValue(days, key, typeof window !== 'undefined')
}

/** 한 칸 넘긴 숫자 — 남은 날 쪽으로 하루. 닿으면 그대로 */
export function nextValue(current: number, days: number): number {
  return current > days ? current - 1 : current < days ? current + 1 : current
}

/** 테스트용 — 이 실행에서 세기를 본 기록을 지운다 */
export function resetFlipMemory(): void {
  shown.clear()
}

function FlipTile({ from, to, accent = false, still = false }: { from: string; to: string; accent?: boolean; still?: boolean }): React.JSX.Element {
  // still: 움직임 줄이기 — 넘기는 반쪽 없이 숫자만 바꾼다
  const flipping = !still && from !== to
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
  prev: number
  cur: number
  step: number
}

/** 'D-33' 을 판으로 보인다. D 는 코럴 판, 숫자는 먹색 판. 읽기 프로그램에는 '출발까지 33일'로 읽힌다.
 *  run: 카드가 지금 보이는지. 카드 줄에서 옆에 숨은 카드는 보일 때까지 남은 날 + 10 에 머물다가, 밀어 넘겨 보이면 그때 센다.
 *  한 번 세기 시작하면 다시 밀려 나가도 끝까지 센다 */
export function FlipCountdown({ days, flipKey, run = true }: { days: number; flipKey: string; run?: boolean }): React.JSX.Element {
  const to = String(days)
  const key = `${flipKey}:${days}`
  const [still] = useState(reduceMotion)
  const [state, setState] = useState<CountState>(() => {
    const start = firstValue(days, key)
    return { prev: start, cur: start, step: 0 }
  })
  // 자리 수가 다르면(자정을 넘겨 10→9) 세지 않고 바로 보인다
  const fits = String(state.prev).length === to.length && String(state.cur).length === to.length
  const prev = fits ? String(state.prev) : to
  const cur = fits ? String(state.cur) : to

  useEffect(() => {
    if (!run && state.step === 0) return
    shown.add(key)
    if (prev === to && cur === to) return
    // 한 칸씩: 지금 숫자를 옛 숫자로 두고 다음 숫자로. 다 닿은 뒤 한 번 더 돌아 넘기는 반쪽을 뗀다
    const timer = setTimeout(
      () =>
        setState((s) =>
          String(s.cur).length === to.length ? { prev: s.cur, cur: nextValue(s.cur, days), step: s.step + 1 } : { prev: days, cur: days, step: s.step + 1 },
        ),
      state.step === 0 ? START_DELAY_MS : STEP_MS,
    )
    return () => clearTimeout(timer)
  }, [key, prev, cur, to, days, state.step, run])

  return (
    <div className="flip-countdown num">
      <span className="visually-hidden">{`출발까지 ${days}일`}</span>
      <span className="flip-row" aria-hidden="true">
        <FlipTile from="D" to="D" accent />
        <span className="flip-dash">-</span>
        {to.split('').map((digit, i) => (
          // 칸마다 key 에 step 을 넣어 넘기는 반쪽 애니메이션을 처음부터 다시 돌린다. 바뀌지 않는 자리는 넘기지 않는다
          <FlipTile key={`${i}-${state.step}`} from={prev[i] ?? digit} to={cur[i] ?? digit} still={still} />
        ))}
      </span>
    </div>
  )
}
