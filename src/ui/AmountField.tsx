// 금액 입력란 + 앱 안 계산기 자판 — 누르면 휴대폰 키보드 대신 아래에서 자판이 올라온다. 사칙연산 식은 닫을 때 계산해 남긴다 (F-07, D-75)
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CurrencyCode } from '../db/schema.ts'
import { currencyExponent, formatMoney } from '../money.ts'
import { Icon } from './icons.tsx'
import { commitText, evaluate, groupExpr, hasOp, keyFromKeyboard, pressKey, toExpr, type CalcKey } from './calc.ts'

type InputAttrs = Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  'id' | 'className' | 'placeholder' | 'aria-label' | 'aria-invalid' | 'aria-describedby'
>

type Props = InputAttrs & {
  value: string
  currency: CurrencyCode
  onChange: (value: string) => void
  /** 화면이 뜨자마자 자판을 연다(새 지출) */
  autoOpen?: boolean
}

type KeyDef = { key: CalcKey | '=' | 'done'; label: string; kind: 'num' | 'op' | 'fn' | 'done'; aria?: string }

const KEYS: KeyDef[] = [
  { key: 'clear', label: 'C', kind: 'fn', aria: '모두 지우기' },
  { key: 'back', label: '⌫', kind: 'fn', aria: '한 글자 지우기' },
  { key: '÷', label: '÷', kind: 'op', aria: '나누기' },
  { key: '×', label: '×', kind: 'op', aria: '곱하기' },
  { key: '7', label: '7', kind: 'num' },
  { key: '8', label: '8', kind: 'num' },
  { key: '9', label: '9', kind: 'num' },
  { key: '−', label: '−', kind: 'op', aria: '빼기' },
  { key: '4', label: '4', kind: 'num' },
  { key: '5', label: '5', kind: 'num' },
  { key: '6', label: '6', kind: 'num' },
  { key: '+', label: '+', kind: 'op', aria: '더하기' },
  { key: '1', label: '1', kind: 'num' },
  { key: '2', label: '2', kind: 'num' },
  { key: '3', label: '3', kind: 'num' },
  { key: '=', label: '=', kind: 'op', aria: '계산' },
  { key: '.', label: '.', kind: 'num', aria: '소수점' },
  { key: '0', label: '0', kind: 'num' },
  { key: '00', label: '00', kind: 'num' },
  { key: 'done', label: '완료', kind: 'done' },
]

export default function AmountField({ value, currency, onChange, autoOpen = false, ...attrs }: Props): React.JSX.Element {
  const [open, setOpen] = useState(autoOpen)
  const inputRef = useRef<HTMLInputElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const expr = toExpr(value)
  // 키를 빠르게 연달아 눌러도 앞 키가 반영된 식에 이어 붙도록 마지막 식을 따로 든다
  const exprRef = useRef(expr)
  exprRef.current = expr

  function press(key: KeyDef['key']): void {
    const cur = exprRef.current
    if (key === 'done') return close()
    const next = key === '=' ? commitText(cur, currency) : pressKey(cur, key, currency)
    if (next !== cur) {
      exprRef.current = next
      onChange(next)
    }
  }

  function close(): void {
    const done = commitText(exprRef.current, currency)
    if (done !== exprRef.current) onChange(done)
    setOpen(false)
  }

  // 실제 키보드(PC)로도 친다. Enter·Esc 는 닫기
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Enter' || e.key === 'Escape' || e.key === 'Tab') {
        if (e.key !== 'Tab') e.preventDefault()
        close()
        return
      }
      if (e.key === '=') {
        e.preventDefault()
        press('=')
        return
      }
      const key = keyFromKeyboard(e.key)
      if (key === null) return
      e.preventDefault()
      press(key)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // 자판이 입력란을 가리면 스크롤 상자(#root, D-38)를 올린다. 맨 아래 칸도 올라오게 자판 높이만큼 아래 여백을 준다
  useLayoutEffect(() => {
    if (!open) return
    const root = document.getElementById('root')
    const sheet = sheetRef.current
    const input = inputRef.current
    if (root === null || sheet === null || input === null) return
    const height = sheet.getBoundingClientRect().height
    // 아래 시트(D-95) 안의 칸이면 시트가 자판 높이(--keypad-h)만큼 올라가고, 칸은 시트 안에서 보이게 굴린다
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

  const preview = open && hasOp(expr) ? evaluate(expr, currency) : undefined
  const noDot = currencyExponent(currency) === 0

  return (
    <>
      <input
        {...attrs}
        ref={inputRef}
        readOnly
        inputMode="none"
        autoComplete="off"
        aria-haspopup="true"
        aria-expanded={open}
        value={groupExpr(expr)}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
      />
      {open &&
        createPortal(
          <>
            <div className="keypad-scrim" onClick={close} aria-hidden="true" />
            <div ref={sheetRef} className="keypad-sheet" role="group" aria-label="계산기 자판">
              <div className="keypad-preview num" aria-live="polite">
                {preview === null ? '계산할 수 없어요' : preview !== undefined ? `= ${formatMoney(preview, currency)}` : ''}
              </div>
              <div className="keypad-grid">
                {KEYS.map((k) => (
                  <button
                    key={k.key}
                    type="button"
                    className={`keypad-key keypad-${k.kind}`}
                    aria-label={k.aria}
                    disabled={k.key === '.' && noDot}
                    // 누르는 동안 입력란 포커스를 뺏지 않는다
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => press(k.key)}
                  >
                    {k.key === 'back' ? <Icon name="backspace" size={24} /> : k.label}
                  </button>
                ))}
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  )
}
