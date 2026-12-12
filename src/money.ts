// 통화 최소 단위 정수 금액의 변환·표시 — 소수 자릿수는 통화 코드 기준 표 하나에서 읽는다 (decisions.md D-09)
import type { CurrencyCode, MinorAmount } from './db/schema.ts'

/**
 * ISO 4217 의 소수 자릿수(minor unit) 중 2 가 아닌 통화만 적는다. 표에 없으면 2 다.
 * 로캘 팩(나라 단위)이 아니라 통화 코드로 찾는다 — 일본 여행 안에서도 USD 영수증이 섞인다
 */
const EXPONENT: Readonly<Record<string, number>> = {
  // 0자리
  KRW: 0, JPY: 0, VND: 0, CLP: 0, ISK: 0, PYG: 0, UGX: 0, XAF: 0, XOF: 0, XPF: 0, KMF: 0, RWF: 0,
  DJF: 0, GNF: 0, VUV: 0, BIF: 0,
  // 3자리
  BHD: 3, KWD: 3, OMR: 3, JOD: 3, TND: 3, IQD: 3, LYD: 3,
}

const SYMBOL: Readonly<Record<string, string>> = {
  KRW: '₩', JPY: '¥', USD: '$', EUR: '€', GBP: '£', TWD: 'NT$', HKD: 'HK$', CNY: '元',
  THB: '฿', VND: '₫', PHP: '₱', AUD: 'A$', CAD: 'C$', SGD: 'S$',
}

export function currencyExponent(currency: CurrencyCode): number {
  return EXPONENT[currency.toUpperCase()] ?? 2
}

export function currencySymbol(currency: CurrencyCode): string {
  return SYMBOL[currency.toUpperCase()] ?? `${currency.toUpperCase()} `
}

/** 기호 없이 숫자만. 천 단위 쉼표와 통화의 소수 자릿수를 붙인다 (`1234567` JPY → `1,234,567`, `1999` USD → `19.99`) */
export function formatMinorNumber(minor: MinorAmount, currency: CurrencyCode): string {
  const exp = currencyExponent(currency)
  const sign = minor < 0 ? '-' : ''
  const abs = Math.abs(Math.trunc(minor))
  const scale = 10 ** exp
  const whole = Math.trunc(abs / scale).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  if (exp === 0) return sign + whole
  const frac = (abs % scale).toString().padStart(exp, '0')
  return `${sign}${whole}.${frac}`
}

export function formatMoney(minor: MinorAmount, currency: CurrencyCode): string {
  return currencySymbol(currency) + formatMinorNumber(minor, currency)
}

/**
 * 사람이 친 금액을 최소 단위 정수로 바꾼다. 쉼표·공백은 무시한다.
 * 통화보다 소수 자릿수가 많거나 숫자가 아니면 null — 반올림해서 조용히 바꾸지 않는다
 */
export function parseMoneyInput(text: string, currency: CurrencyCode): MinorAmount | null {
  const clean = text.replace(/[,\s]/g, '')
  const hit = /^(\d+)(?:\.(\d*))?$/.exec(clean)
  if (hit === null) return null
  const exp = currencyExponent(currency)
  const frac = hit[2] ?? ''
  if (frac.length > exp) return null
  const value = Number(hit[1]) * 10 ** exp + Number(frac.padEnd(exp, '0') || '0')
  return Number.isSafeInteger(value) ? value : null
}

/** 입력란에 다시 채울 때 쓴다. 쉼표 없이 소수점만 */
export function minorToInput(minor: MinorAmount, currency: CurrencyCode): string {
  return formatMinorNumber(minor, currency).replace(/,/g, '')
}

/** S6 통화 고르기 목록. 여행의 통화를 앞에 두고 기호 표에 있는 통화를 잇는다. 같은 통화는 한 번만 */
export function supportedCurrencies(first: readonly CurrencyCode[]): CurrencyCode[] {
  return [...new Set([...first.map((c) => c.toUpperCase()), ...Object.keys(SYMBOL)])]
}
