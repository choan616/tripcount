// 계산기 자판 식 다루기 — 키 하나를 눌렀을 때 식 글자 바꾸기, 식 계산, 화면용 쉼표 넣기 (F-07, D-75)
import type { CurrencyCode, MinorAmount } from '../db/schema.ts'
import { currencyExponent, minorToInput, parseMoneyInput } from '../money.ts'

export type CalcOp = '+' | '−' | '×' | '÷'
export type CalcKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '00' | '.' | CalcOp | 'back' | 'clear'

const OPS: readonly string[] = ['+', '−', '×', '÷']
/** 한 수의 정수 자릿수 한도. 원화 1조 단위면 충분하다 */
const MAX_DIGITS = 12

export function isOp(ch: string): ch is CalcOp {
  return OPS.includes(ch)
}

export function hasOp(expr: string): boolean {
  return [...expr].some(isOp)
}

/** 식 맨 뒤의, 아직 치고 있는 수 */
function lastOperand(expr: string): string {
  let i = expr.length
  while (i > 0 && !isOp(expr[i - 1]!)) i--
  return expr.slice(i)
}

/** 입력란에 들어 있던 글자를 식으로 받는다. 쉼표·공백은 버리고, 키보드 기호는 자판 기호로 */
export function toExpr(text: string): string {
  return text.replace(/[,\s]/g, '').replace(/-/g, '−').replace(/\*/g, '×').replace(/\//g, '÷')
}

export function pressKey(expr: string, key: CalcKey, currency: CurrencyCode): string {
  if (key === 'clear') return ''
  if (key === 'back') return expr.slice(0, -1)
  const exp = currencyExponent(currency)
  const cur = lastOperand(expr)
  const head = expr.slice(0, expr.length - cur.length)

  if (isOp(key)) {
    if (expr === '') return expr // 음수로 시작하지 않는다
    const last = expr[expr.length - 1]!
    if (isOp(last)) return expr.slice(0, -1) + key // 연산 기호를 바꿔 누름
    return (last === '.' ? expr.slice(0, -1) : expr) + key
  }

  if (key === '.') {
    if (exp === 0 || cur.includes('.')) return expr
    return head + (cur === '' ? '0.' : `${cur}.`)
  }

  // 숫자, 00
  const dot = cur.indexOf('.')
  if (dot >= 0) {
    // 통화 소수 자릿수를 넘는 숫자는 받지 않는다
    const room = exp - (cur.length - dot - 1)
    if (room <= 0) return expr
    return head + cur + key.slice(0, room)
  }
  if (cur === '0' || cur === '') {
    const digit = key === '00' ? '0' : key
    return head + digit
  }
  if (cur.length + key.length > MAX_DIGITS) return expr
  return head + cur + key
}

/**
 * 식을 계산해 통화 최소 단위 정수로. 곱하기·나누기를 먼저 한다. 끝에 남은 연산 기호·소수점은 무시한다.
 * 0 으로 나누거나 결과가 음수·안전 정수 밖이면 null. 소수 자릿수 밖은 반올림한다(1000÷3 엔 → 333)
 */
export function evaluate(expr: string, currency: CurrencyCode): MinorAmount | null {
  let text = expr
  while (text !== '' && (isOp(text[text.length - 1]!) || text.endsWith('.'))) text = text.slice(0, -1)
  if (text === '') return null
  if (!hasOp(text)) return parseMoneyInput(text, currency)

  const tokens = text.split(/([+−×÷])/)
  const nums: number[] = []
  const ops: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!
    if (i % 2 === 1) {
      ops.push(t)
      continue
    }
    if (!/^\d+(\.\d*)?$/.test(t)) return null
    nums.push(Number(t))
  }
  // 곱하기·나누기 먼저
  const terms: number[] = [nums[0]!]
  const signs: string[] = []
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!
    const n = nums[i + 1]!
    if (op === '×') terms[terms.length - 1]! *= n
    else if (op === '÷') {
      if (n === 0) return null
      terms[terms.length - 1]! /= n
    } else {
      terms.push(n)
      signs.push(op)
    }
  }
  let total = terms[0]!
  for (let i = 0; i < signs.length; i++) total = signs[i] === '+' ? total + terms[i + 1]! : total - terms[i + 1]!
  const minor = Math.round(total * 10 ** currencyExponent(currency))
  if (!Number.isSafeInteger(minor) || minor < 0) return null
  return minor
}

/**
 * 자판을 닫을 때 입력란에 남길 글자. 식이면 계산한 값, 아니면 끝 소수점만 뗀다.
 * 계산할 수 없는 식은 그대로 남겨 저장할 때 금액 오류로 알린다
 */
export function commitText(expr: string, currency: CurrencyCode): string {
  if (!hasOp(expr)) return expr.endsWith('.') ? expr.slice(0, -1) : expr
  const minor = evaluate(expr, currency)
  return minor === null ? expr : minorToInput(minor, currency)
}

/** 화면에 보일 식. 수마다 천 단위 쉼표 (`12000+3500` → `12,000+3,500`) */
export function groupExpr(expr: string): string {
  return expr.replace(/\d+/g, (run, offset: number) => (expr[offset - 1] === '.' ? run : run.replace(/\B(?=(\d{3})+(?!\d))/g, ',')))
}

/** 실제 키보드 키를 자판 키로. 해당 없으면 null */
export function keyFromKeyboard(key: string): CalcKey | null {
  if (/^[0-9]$/.test(key)) return key as CalcKey
  switch (key) {
    case '.':
    case ',':
      return '.'
    case '+':
      return '+'
    case '-':
      return '−'
    case '*':
    case 'x':
      return '×'
    case '/':
      return '÷'
    case 'Backspace':
      return 'back'
    case 'Delete':
      return 'clear'
    default:
      return null
  }
}
