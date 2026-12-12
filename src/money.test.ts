// 금액 변환·표시 고정 — 통화별 소수 자릿수와 입력 파싱의 거부 조건
import { describe, expect, it } from 'vitest'
import { currencyExponent, formatMoney, minorToInput, parseMoneyInput } from './money.ts'

describe('currencyExponent', () => {
  it('원·엔은 0, 달러·대만달러는 2, 디나르는 3, 모르는 통화는 2', () => {
    expect(currencyExponent('KRW')).toBe(0)
    expect(currencyExponent('jpy')).toBe(0)
    expect(currencyExponent('USD')).toBe(2)
    expect(currencyExponent('TWD')).toBe(2)
    expect(currencyExponent('KWD')).toBe(3)
    expect(currencyExponent('XYZ')).toBe(2)
  })
})

describe('formatMoney', () => {
  it('천 단위 쉼표와 소수 자릿수', () => {
    expect(formatMoney(800000, 'KRW')).toBe('₩800,000')
    expect(formatMoney(8420, 'JPY')).toBe('¥8,420')
    expect(formatMoney(1999, 'USD')).toBe('$19.99')
    expect(formatMoney(5, 'EUR')).toBe('€0.05')
    expect(formatMoney(-1234500, 'KWD')).toBe('KWD -1,234.500')
  })
})

describe('parseMoneyInput', () => {
  it('쉼표·공백을 무시하고 최소 단위 정수로', () => {
    expect(parseMoneyInput('800,000', 'KRW')).toBe(800000)
    expect(parseMoneyInput(' 12.5 ', 'USD')).toBe(1250)
    expect(parseMoneyInput('12.', 'USD')).toBe(1200)
    expect(parseMoneyInput('0', 'JPY')).toBe(0)
  })
  it('소수 자릿수가 넘치거나 숫자가 아니면 null', () => {
    expect(parseMoneyInput('100.5', 'KRW')).toBeNull()
    expect(parseMoneyInput('1.234', 'USD')).toBeNull()
    expect(parseMoneyInput('-5', 'USD')).toBeNull()
    expect(parseMoneyInput('', 'USD')).toBeNull()
    expect(parseMoneyInput('1e5', 'USD')).toBeNull()
  })
  it('minorToInput 과 왕복한다', () => {
    expect(parseMoneyInput(minorToInput(123456, 'USD'), 'USD')).toBe(123456)
    expect(minorToInput(800000, 'KRW')).toBe('800000')
  })
})
