// 출발 전 여행 카드의 D-day 플립 숫자판 — 숫자 판이 위아래 반으로 넘어가며 하루 앞 숫자에서 오늘 숫자로 바뀐다 (D-98)
import { useEffect, useState } from 'react'

/** 넘김 한 번 길이(위 반 + 아래 반). screens.css 의 .flip-flap 애니메이션과 같게 */
export const FLIP_MS = 600
/** 카드가 그려진 뒤 넘김을 시작하기까지. 화면이 뜨자마자 넘어가면 못 보고 지나간다 */
export const FLIP_DELAY_MS = 350

/** 이 앱 실행에서 이미 넘김을 보여 준 카드(여행 id:남은 날). 목록으로 돌아올 때마다 다시 넘기지 않는다 */
const shown = new Set<string>()

function reduceMotion(): boolean {
  return typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
}

/** 처음 보이는 숫자. 이 실행에서 처음 보는 카드면 하루 앞 숫자(N+1)에서 시작해 N 으로 넘긴다.
 *  자리 수가 바뀌면(10→9) 판 수가 달라 넘기지 않는다. 움직임 줄이기·서버 렌더도 넘기지 않는다 */
export function initialFrom(days: number, key: string, canAnimate: boolean): string {
  const to = String(days)
  const from = String(days + 1)
  if (!canAnimate || shown.has(key) || from.length !== to.length) return to
  return from
}

/** 테스트용 — 이 실행에서 넘김을 본 기록을 지운다 */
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

/** 'D-33' 을 판으로 보인다. D 는 코럴 판, 숫자는 먹색 판. 읽기 프로그램에는 '출발까지 33일'로 읽힌다 */
export function FlipCountdown({ days, flipKey }: { days: number; flipKey: string }): React.JSX.Element {
  const to = String(days)
  const key = `${flipKey}:${days}`
  const [from, setFrom] = useState(() => initialFrom(days, key, reduceMotion()))
  const shownFrom = from.length === to.length ? from : to

  useEffect(() => {
    shown.add(key)
    if (shownFrom === to) return
    const timer = setTimeout(() => setFrom(to), FLIP_DELAY_MS + FLIP_MS + 50)
    return () => clearTimeout(timer)
  }, [key, shownFrom, to])

  return (
    <div className="flip-countdown num">
      <span className="visually-hidden">{`출발까지 ${days}일`}</span>
      <span className="flip-row" aria-hidden="true">
        <FlipTile from="D" to="D" accent />
        <span className="flip-dash">-</span>
        {to.split('').map((digit, i) => (
          <FlipTile key={i} from={shownFrom[i]!} to={digit} />
        ))}
      </span>
    </div>
  )
}
