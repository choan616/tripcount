// 트립샐러드 꾸밈 — 테마별 마스코트(라임이·아보카도·래디시), 빈 화면 말풍선, 제목 옆 토핑 조각 (D-113)
import type { ReactNode } from 'react'

const INK = '#1D2024'
const LEAF = '#5FAE48'
const LEAF_LIGHT = '#79C35A'

/** 눈·입·볼. dy 만큼 아래로 내린다 */
function Face({ dy = 0, ink = INK, cheek = '#F7A6B8' }: { dy?: number; ink?: string; cheek?: string }): React.JSX.Element {
  return (
    <>
      <circle cx={-5.5} cy={-1 + dy} r={2} fill={ink} />
      <circle cx={5.5} cy={-1 + dy} r={2} fill={ink} />
      <path d={`M-3.6 ${4.2 + dy}q3.6 3.4 7.2 0`} stroke={ink} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      <circle cx={-10} cy={3.5 + dy} r={2.2} fill={cheek} opacity={0.8} />
      <circle cx={10} cy={3.5 + dy} r={2.2} fill={cheek} opacity={0.8} />
    </>
  )
}

function Sprout({ y }: { y: number }): React.JSX.Element {
  return (
    <>
      <path d={`M0 ${y}C-1 ${y - 6} -6 ${y - 9} -11 ${y - 8}C-9 ${y - 3} -5 ${y} 0 ${y}Z`} fill={LEAF} />
      <path d={`M0 ${y}C2 ${y - 7} 8 ${y - 9} 12 ${y - 7}C9 ${y - 2} 5 ${y} 0 ${y}Z`} fill={LEAF_LIGHT} />
    </>
  )
}

// 라임 단면 결: 안쪽 r9 에서 바깥 r13 까지 60° 마다
const LIME_RAYS = [0, 60, 120, 180, 240, 300].map((a) => {
  const r = (a * Math.PI) / 180
  return [9 * Math.cos(r), 9 * Math.sin(r), 13 * Math.cos(r), 13 * Math.sin(r)].map((v) => Math.round(v * 10) / 10)
})

/**
 * 테마별 친구. 셋을 다 그려 두고 tokens 의 <html data-theme> 에 따라 CSS 가 하나만 보인다
 * (먹·라임 라임이, 숲 아보카도, 와인 래디시). 테마를 바꾸면 다시 그리지 않아도 바로 바뀐다.
 * 캐릭터 색은 랜드마크처럼 제 색이라 테마 토큰을 쓰지 않는다
 */
export function Mascot({ className = '' }: { className?: string }): React.JSX.Element {
  return (
    <svg className={`mascot ${className}`.trim()} viewBox="-26 -30 52 54" aria-hidden="true" focusable="false">
      <ellipse cx={0} cy={20} rx={13} ry={2.6} fill={INK} opacity={0.1} />
      <g className="friend friend-lime">
        <Sprout y={-17} />
        <circle r={18} fill="#8DB52C" />
        <circle r={15.5} fill="#C5EA55" />
        <g stroke="#E4F5A8" strokeWidth={1.4} opacity={0.9}>
          {LIME_RAYS.map(([x1, y1, x2, y2], i) => (
            <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />
          ))}
        </g>
        <Face />
      </g>
      <g className="friend friend-avocado">
        <path d="M0-21C9-21 13-12 16-3C19 7 13 18 0 18C-13 18-19 7-16-3C-13-12-9-21 0-21Z" fill="#1E5A45" />
        <path d="M0-17.5C7-17.5 10-10 12.6-2.5C15 6 10 15 0 15C-10 15-15 6-12.6-2.5C-10-10-7-17.5 0-17.5Z" fill="#DCEB9A" />
        <circle cy={5} r={7} fill="#E3A400" />
        <circle cx={-2.2} cy={2.8} r={1.8} fill="#fff" opacity={0.45} />
        <Face dy={-9} cheek="#F2A0A0" />
      </g>
      <g className="friend friend-radish">
        <Sprout y={-15} />
        <path d="M0-16C11-16 18-8 17 2C16 11 8 17 0 17C-8 17-16 11-17 2C-18-8-11-16 0-16Z" fill="#C2477F" />
        <path d="M-12 9C-8 15-3 17 0 17C3 17 8 15 12 9C6 12-6 12-12 9Z" fill="#fff" opacity={0.9} />
        <path d="M0 17v4" stroke="#C2477F" strokeWidth={1.6} strokeLinecap="round" />
        <Face ink="#2B2029" cheek="#F9C9DC" />
      </g>
    </svg>
  )
}

/** 빈 화면 안내: 친구가 말풍선으로 말한다. 안내 글(.empty-text)은 children 으로 그대로 받는다 */
export function FriendSay({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <div className="friend-say">
      <Mascot />
      <div className="friend-bubble">{children}</div>
    </div>
  )
}

/** 여행 이름 옆 샐러드 토핑 조각(라임·잎·토마토). 글자처럼 줄에 서고 읽기 프로그램은 건너뛴다 */
export function Garnish(): React.JSX.Element {
  return (
    <svg className="garnish" viewBox="0 0 40 18" aria-hidden="true" focusable="false">
      <g transform="translate(9 9) rotate(-14)">
        <path d="M-7 0A7 7 0 0 0 7 0Z" fill="#C5EA55" stroke="#8DB52C" strokeWidth={1.4} strokeLinejoin="round" />
        <path d="M0 0L-4 4.2M0 0V5.4M0 0L4 4.2" stroke="#8DB52C" strokeWidth={1} strokeLinecap="round" />
      </g>
      <g transform="translate(23 7) rotate(28)">
        <path d="M-6 0C-3-4.5 3-4.5 6 0C3 4.5-3 4.5-6 0Z" fill={LEAF} />
        <path d="M-4.5 0H4.5" stroke="#3F8A30" strokeWidth={0.9} strokeLinecap="round" />
      </g>
      <circle cx={34} cy={11} r={3.6} fill="#E5483D" />
      <circle cx={32.9} cy={9.8} r={1} fill="#fff" opacity={0.55} />
    </svg>
  )
}
