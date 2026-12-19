// 시간 입력란 + 앱 안 시간 휠 — 누르면 브라우저마다 다른 시간 고르기 창 대신 아래에서 시·분 휠이 올라온다 (D-96, 영수증 확인 D-104, 지출 입력 D-109). 한 칸 넘어갈 때 손끝 진동 (D-100)
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fromMinutes, minuteOptions, toMinutes } from '../schedule/clock.ts'
import { haptic } from './haptic.ts'

type Props = Pick<React.InputHTMLAttributes<HTMLInputElement>, 'id' | 'aria-label' | 'aria-invalid' | 'aria-describedby'> & {
  /** 입력란에 더할 클래스(영수증 확인 칸 모양 등, D-104) */
  className?: string
  /** 'HH:MM' 이거나 빈 문자열 */
  value: string
  /** 휠 위에 보이는 이름(시작 시간·끝 시간) */
  label: string
  /** 빈 칸을 열 때 휠이 서는 시각 */
  fallback: string
  onChange: (value: string) => void
}

/** 휠 한 줄 높이(px). CSS .time-wheel-item 높이와 같다 */
const ROW = 44
const HOURS = Array.from({ length: 24 }, (_, h) => h)
const two = (n: number): string => String(n).padStart(2, '0')

function Wheel({ label, options, index, onPick }: { label: string; options: number[]; index: number; onPick: (i: number) => void }): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  /** 마지막으로 알린 자리. 굴리는 동안 같은 자리를 여러 번 알리지 않는다 */
  const last = useRef(index)
  const [shown, setShown] = useState(index)

  // 처음 한 번만 지금 값 자리로 굴려 둔다. 그 뒤로는 손가락·키·누르기가 굴린다
  useLayoutEffect(() => {
    if (ref.current !== null) ref.current.scrollTop = index * ROW
  }, [])

  const goTo = (i: number): void => {
    const to = Math.max(0, Math.min(options.length - 1, i))
    ref.current?.scrollTo({ top: to * ROW, behavior: 'smooth' })
  }

  return (
    <div
      ref={ref}
      className="time-wheel"
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={options[0]}
      aria-valuemax={options[options.length - 1]}
      aria-valuenow={options[shown]}
      aria-valuetext={`${options[shown]}${label}`}
      onScroll={(e) => {
        const i = Math.max(0, Math.min(options.length - 1, Math.round(e.currentTarget.scrollTop / ROW)))
        setShown(i)
        if (i !== last.current) {
          last.current = i
          haptic(6)
          onPick(i)
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          goTo(last.current + (e.key === 'ArrowUp' ? -1 : 1))
        }
      }}
    >
      {options.map((n, i) => (
        <div key={n} className={`time-wheel-item num${i === shown ? ' is-selected' : ''}`} aria-hidden="true" onClick={() => goTo(i)}>
          {two(n)}
        </div>
      ))}
    </div>
  )
}

export default function TimeField({ value, label, fallback, onChange, className, ...attrs }: Props): React.JSX.Element {
  const [minutes, setMinutes] = useState<number[] | null>(null)
  const open = minutes !== null
  const inputRef = useRef<HTMLInputElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  // 시·분을 연달아 굴려도 앞 바퀴가 바꾼 값에 이어 셈하도록 마지막 값을 따로 든다
  const valueRef = useRef(value)
  valueRef.current = value
  /** 닫으며 입력란에 포커스를 돌려줄 때 다시 열리지 않게 한다 */
  const returning = useRef(false)

  function openSheet(): void {
    if (open) return
    if (returning.current) {
      returning.current = false
      return
    }
    const start = toMinutes(valueRef.current) ?? toMinutes(fallback) ?? 9 * 60
    const clock = fromMinutes(start)
    if (clock !== valueRef.current) {
      valueRef.current = clock
      onChange(clock)
    }
    setMinutes(minuteOptions(start % 60))
  }

  /** 키보드로 닫으면 입력란에 포커스를 돌려준다. 손가락으로 닫을 땐 돌려주지 않는다 — 폰에서 입력 도구줄이 뜰 수 있다 */
  function close(refocus = false): void {
    setMinutes(null)
    if (!refocus) return
    returning.current = true
    inputRef.current?.focus({ preventScroll: true })
    // onFocus 가 오지 않았어도 다음 누르기를 막지 않게 풀어 둔다
    window.setTimeout(() => (returning.current = false), 0)
  }

  function pick(h: number, m: number): void {
    const next = fromMinutes(h * 60 + m)
    if (next !== valueRef.current) {
      valueRef.current = next
      onChange(next)
    }
  }

  // Enter·Esc 로 닫는다
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault()
        close(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // 휠이 입력란을 가리면 스크롤 상자(#root, D-38)를 올린다. 열리면 시 바퀴에 포커스를 둔다(키보드로 고르기)
  useLayoutEffect(() => {
    if (!open) return
    const root = document.getElementById('root')
    const sheet = sheetRef.current
    const input = inputRef.current
    if (root === null || sheet === null || input === null) return
    sheet.querySelector<HTMLElement>('.time-wheel')?.focus({ preventScroll: true })
    const height = sheet.getBoundingClientRect().height
    // 지출 입력 아래 시트(D-95) 안의 칸이면 계산기 자판처럼 시트를 휠 높이(--keypad-h)만큼 올리고 칸은 시트 안에서 굴린다 (D-109)
    const html = document.documentElement
    html.style.setProperty('--keypad-h', `${height}px`)
    if (input.closest('.bottom-sheet') !== null) {
      const timer = window.setTimeout(() => input.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 320)
      return () => {
        window.clearTimeout(timer)
        html.style.removeProperty('--keypad-h')
      }
    }
    const before = root.style.paddingBottom
    root.style.paddingBottom = `${height}px`
    const overlap = input.getBoundingClientRect().bottom + 16 - (window.innerHeight - height)
    if (overlap > 0) root.scrollBy({ top: overlap, behavior: 'smooth' })
    return () => {
      root.style.paddingBottom = before
      html.style.removeProperty('--keypad-h')
    }
  }, [open])

  const now = toMinutes(value) ?? 0
  const hour = Math.floor(now / 60)
  const minute = now % 60

  return (
    <>
      <input
        {...attrs}
        ref={inputRef}
        className={`time-field num${className === undefined ? '' : ` ${className}`}`}
        readOnly
        inputMode="none"
        autoComplete="off"
        placeholder="--:--"
        aria-haspopup="dialog"
        aria-expanded={open}
        value={value}
        onFocus={openSheet}
        onClick={openSheet}
      />
      {open &&
        createPortal(
          <>
            <div className="keypad-scrim" onClick={() => close()} aria-hidden="true" />
            <div ref={sheetRef} className="keypad-sheet time-sheet" role="dialog" aria-label={`${label} 고르기`}>
              <div className="time-sheet-head">
                <span className="time-sheet-title">{label}</span>
                <button type="button" className="time-sheet-done" onClick={() => close()}>
                  완료
                </button>
              </div>
              <div className="time-wheels">
                <Wheel label="시" options={HOURS} index={hour} onPick={(i) => pick(HOURS[i]!, toMinutes(valueRef.current)! % 60)} />
                <span className="time-wheel-colon" aria-hidden="true">
                  :
                </span>
                <Wheel
                  label="분"
                  options={minutes}
                  index={Math.max(0, minutes.indexOf(minute))}
                  onPick={(i) => pick(Math.floor(toMinutes(valueRef.current)! / 60), minutes[i]!)}
                />
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  )
}
