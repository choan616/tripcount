// 계산기 자판 식 테스트 — 키 입력 규칙, 통화 소수 자릿수, 계산 순서, 닫을 때 남는 값
import { describe, expect, it } from 'vitest'
import { commitText, evaluate, groupExpr, keyFromKeyboard, pressKey, toExpr, type CalcKey } from './calc.ts'

function type(keys: CalcKey[], currency = 'JPY', start = ''): string {
  return keys.reduce((expr, k) => pressKey(expr, k, currency), start)
}

describe('pressKey', () => {
  it('숫자를 잇고 앞자리 0 은 바꾼다', () => {
    expect(type(['0', '1', '2', '0', '0'])).toBe('1200')
    expect(type(['0', '00'])).toBe('0')
    expect(type(['00', '5'])).toBe('5')
  })

  it('0 자리 통화(엔·원)는 소수점을 받지 않는다', () => {
    expect(type(['1', '.', '5'], 'JPY')).toBe('15')
    expect(type(['1', '.', '5'], 'KRW')).toBe('15')
  })

  it('2 자리 통화는 소수 둘째 자리까지만, 빈 수에 점을 누르면 0.', () => {
    expect(type(['1', '9', '.', '9', '9', '9'], 'USD')).toBe('19.99')
    expect(type(['.', '5'], 'USD')).toBe('0.5')
    expect(type(['1', '.', '5', '00'], 'USD')).toBe('1.50')
    expect(type(['1', '.', '.', '2'], 'USD')).toBe('1.2')
  })

  it('연산 기호는 빈 식에 안 붙고, 연달아 누르면 바꾼다', () => {
    expect(type(['+'])).toBe('')
    expect(type(['1', '+', '×', '2'])).toBe('1×2')
    expect(type(['1', '.', '+'], 'USD')).toBe('1+')
  })

  it('지우기는 한 글자, C 는 전부', () => {
    expect(type(['1', '2', '+', 'back'])).toBe('12')
    expect(type(['1', '2', 'clear'])).toBe('')
  })

  it('한 수는 12 자리까지', () => {
    const twelve: CalcKey[] = Array.from({ length: 12 }, () => '9')
    expect(type([...twelve, '9'])).toBe('9'.repeat(12))
    expect(type([...twelve, '+', '1'])).toBe(`${'9'.repeat(12)}+1`)
  })
})

describe('evaluate', () => {
  it('곱하기·나누기를 먼저 한다', () => {
    expect(evaluate('1200+300×2', 'JPY')).toBe(1800)
    expect(evaluate('1000−200÷4', 'JPY')).toBe(950)
  })

  it('통화 최소 단위로 반올림한다', () => {
    expect(evaluate('1000÷3', 'JPY')).toBe(333)
    expect(evaluate('10÷3', 'USD')).toBe(333)
    expect(evaluate('0.1+0.2', 'USD')).toBe(30)
    expect(evaluate('19.99×3', 'USD')).toBe(5997)
  })

  it('끝에 남은 기호는 무시하고, 0 으로 나누기·음수는 null', () => {
    expect(evaluate('1200+', 'JPY')).toBe(1200)
    expect(evaluate('5÷0', 'JPY')).toBeNull()
    expect(evaluate('100−300', 'JPY')).toBeNull()
    expect(evaluate('', 'JPY')).toBeNull()
  })
})

describe('commitText', () => {
  it('식은 계산한 값, 수는 그대로(끝 점만 뗀다)', () => {
    expect(commitText('1200+800', 'JPY')).toBe('2000')
    expect(commitText('12.50×2', 'USD')).toBe('25.00')
    expect(commitText('12.', 'USD')).toBe('12')
    expect(commitText('980', 'JPY')).toBe('980')
  })

  it('계산할 수 없는 식은 남겨 저장 때 오류로 알린다', () => {
    expect(commitText('5÷0', 'JPY')).toBe('5÷0')
  })
})

describe('보조', () => {
  it('화면용 쉼표는 정수 부분에만', () => {
    expect(groupExpr('12000+3500')).toBe('12,000+3,500')
    expect(groupExpr('1234.5678')).toBe('1,234.5678')
  })

  it('입력란 글자와 키보드 키를 자판 식으로', () => {
    expect(toExpr('1,200')).toBe('1200')
    expect(toExpr('3-1*2/1')).toBe('3−1×2÷1')
    expect(keyFromKeyboard('7')).toBe('7')
    expect(keyFromKeyboard('-')).toBe('−')
    expect(keyFromKeyboard('Backspace')).toBe('back')
    expect(keyFromKeyboard('a')).toBeNull()
  })
})

describe('AmountField', () => {
  it('휴대폰 키보드를 띄우지 않는 읽기 전용 칸에 쉼표 든 값을 보인다', async () => {
    const { createElement } = await import('react')
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { default: AmountField } = await import('./AmountField.tsx')
    const html = renderToStaticMarkup(createElement(AmountField, { value: '12000+3500', currency: 'JPY', onChange: () => {}, 'aria-label': '금액' }))
    expect(html).toContain('readOnly=""')
    expect(html).toContain('inputMode="none"')
    expect(html).toContain('value="12,000+3,500"')
    expect(html).toContain('aria-expanded="false"')
  })
})
