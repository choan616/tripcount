// 영수증 OCR 텍스트 파서 — 공통 엔진(형태 필터 → 라벨 판정 → 계산 검증 → 위치)에 로캘 팩 키워드를 끼워 금액·통화·날짜·시각·가게명·결제수단 후보와 신뢰도를 낸다 (PRD '파싱 규칙')
import type { ClockTime, CurrencyCode, IsoDate, MinorAmount, PaymentMethod } from '../db/schema.ts'
import { currencyExponent } from '../money.ts'
import type { LocalePack } from './locale/index.ts'

export type Confidence = 'high' | 'low'

export interface AmountCandidate {
  amount: MinorAmount
  /** 높을수록 합계일 가능성이 크다. 칩 순서에만 쓴다 */
  score: number
  /** 왜 골랐는지 — 확인 화면 칩의 설명과 테스트에 쓴다 */
  reasons: string[]
}

export interface ParsedReceipt {
  currency: CurrencyCode
  /** 합계. 못 찾으면 null — 확인 화면이 '수기 입력' 카드로 보인다 (PRD 처리 단계 6) */
  total: { amount: MinorAmount; confidence: Confidence } | null
  /** 점수순, 서로 다른 값 최대 3개. 둘 이상이면 확인 화면이 칩으로 고르게 한다 */
  candidates: AmountCandidate[]
  date: { value: IsoDate; confidence: Confidence } | null
  time: ClockTime | null
  merchant: string | null
  paymentMethod: PaymentMethod | null
}

export interface ParseOptions {
  /** 기호로 통화를 못 정할 때 쓴다. 여행의 기본 통화 */
  defaultCurrency: CurrencyCode
  /** 날짜 후보가 여럿이면(월·일 순서, 연도 두 자리) 이 범위 안의 것을 고른다. 여행의 준비 시작일~귀국일 */
  dateRange?: { from: IsoDate; to: IsoDate }
}

type Role = 'total' | 'subtotal' | 'tax' | 'tender' | 'change' | 'tip' | 'exclude' | 'none'

interface Token {
  amount: MinorAmount
  line: number
  /** 바로 앞이나 뒤에 통화 기호가 붙었다 */
  symbol: boolean
}

/** 비교용 줄: 전각→반각, 대문자, 공백 제거. jpn 모델은 글자 사이마다 공백을 넣는다(合 計) */
function compact(line: string): string {
  return line.normalize('NFKC').toUpperCase().replace(/\s+/g, '')
}

/**
 * 숫자를 읽기 좋게 고친다. jpn 모델은 ¥ 를 \ 나 Y 로 읽고, 구분 기호 앞뒤에 공백을 넣는다(\1 .529, Y1, 058).
 * 숫자 사이의 O·o 는 0 으로 본다
 */
export function normalizeLine(line: string): string {
  let s = line.normalize('NFKC')
  s = s.replace(/[\\]\s*(?=\d)/g, '¥').replace(/(^|[^A-Za-z])Y\s*(?=\d)/g, '$1¥')
  s = s.replace(/(\d)[Oo](?=\d)/g, '$10').replace(/(\d)\s*[、，]\s*(?=\d)/g, '$1,')
  // 구분 기호 앞뒤 공백 붙이기. 겹치는 경우가 있어 두 번 돈다
  for (let i = 0; i < 2; i++) s = s.replace(/(\d)\s*([,.])\s*(\d)/g, '$1$2$3')
  // 통화 기호 바로 뒤의 '4 360' 은 공백을 천 단위 구분으로 읽은 것이다
  s = s.replace(/([¥$€£₩])\s*(\d{1,3}) (\d{3})(?!\d)/g, '$1$2,$3')
  return s
}

const SYMBOL_BEFORE = /(?:[¥$€£₩]|NT\$|HK\$|MOP\$?|US\$|A\$|C\$|S\$)\s*$/i
const SYMBOL_AFTER = /^\s*(?:円|원|元|圓|[¥$€£₩])/
/** 수량·용량·비율 단위가 뒤에 붙은 숫자는 금액이 아니다 */
const UNIT_AFTER = /^\s*(?:ML|L\b|G\b|KG|個|点|點|コ|개|%|％|号|番|年|月|日|時|分|명|人)/i
/** 전화·등록번호·카드번호 줄 */
const ID_LINE = /TEL|電話|전화|FAX|登録番号|사업자|등록번호|No\.|NO\.|#|\*{2,}|会員|レジ|POS|승인번호|카드번호|가맹점/i

/**
 * 한 줄에서 금액이 될 수 있는 숫자를 뽑는다(형태 필터).
 * 날짜·시각·전화번호(/ : - 가 붙음), 마스킹 카드번호(*), 수량·용량, 쉼표 없는 다섯 자리 이상(바코드·전표 번호)은 뺀다
 */
export function amountTokens(rawLine: string, currency: CurrencyCode, lineIndex = 0): Token[] {
  const line = normalizeLine(rawLine)
  const exp = currencyExponent(currency)
  const tokens: Token[] = []
  const re = /\d[\d,.]*/g
  for (let m = re.exec(line); m !== null; m = re.exec(line)) {
    let text = m[0].replace(/[,.]+$/, '')
    const start = m.index
    const end = start + text.length
    const before = line.slice(0, start)
    const after = line.slice(end)
    if (/[/:\-*~]\s*$/.test(before) || /^\s*[/:*~]/.test(after) || /^-\d/.test(after)) continue
    if (/^\s*-\s*\d/.test(after)) continue
    if (UNIT_AFTER.test(after)) continue
    const symbol = SYMBOL_BEFORE.test(before) || SYMBOL_AFTER.test(after)
    if (ID_LINE.test(line) && !symbol) continue
    const amount = toMinor(text, exp)
    if (amount === null || amount <= 0) continue
    const digitsOnly = /^\d+$/.test(text)
    if (digitsOnly && text.length >= 5 && !symbol) continue
    if (digitsOnly && text.length > 1 && text.startsWith('0')) continue
    // 기호 없는 한 자리 숫자는 수량·번호다
    if (digitsOnly && text.length === 1 && !symbol) continue
    tokens.push({ amount, line: lineIndex, symbol })
    text = ''
  }
  return tokens
}

/**
 * 숫자 문자열을 통화 최소 단위로. 지수 0(원·엔)이면 '1.529' 도 천 단위로 본다 — OCR 이 쉼표를 마침표로 읽는다.
 * 지수 2 면 끝의 [.,]dd 를 소수로 보고, 소수가 없으면 정수 금액으로 본다(대만 '325' → 32500)
 */
export function toMinor(text: string, exp: number): MinorAmount | null {
  if (!/^\d+(?:[,.]\d+)*$/.test(text)) return null
  const grouped = /^\d{1,3}(?:[,.]\d{3})+$/
  let whole: string
  let frac = ''
  if (exp === 0) {
    if (grouped.test(text) || /^\d+$/.test(text)) whole = text.replace(/[,.]/g, '')
    else {
      // 1529.00 처럼 0 소수만 받아 준다
      const m = /^([\d,.]*?\d)[.,](0{1,2})$/.exec(text)
      if (m === null || !grouped.test(m[1]!) && !/^\d+$/.test(m[1]!)) return null
      whole = m[1]!.replace(/[,.]/g, '')
    }
  } else {
    const m = /^(.*?)[.,](\d{1,2})$/.exec(text)
    if (m !== null && !(grouped.test(text) && m[2]!.length === 3)) {
      if (m[1] !== '' && !grouped.test(m[1]!) && !/^\d+$/.test(m[1]!)) return null
      whole = m[1]!.replace(/[,.]/g, '')
      frac = m[2]!
    } else if (grouped.test(text) || /^\d+$/.test(text)) {
      whole = text.replace(/[,.]/g, '')
    } else return null
  }
  if (whole.length > 9) return null
  const value = Number(whole || '0') * 10 ** exp + Number(frac.padEnd(exp, '0').slice(0, exp) || '0')
  return Number.isSafeInteger(value) ? value : null
}

function has(line: string, keywords: readonly string[] | undefined): boolean {
  return (keywords ?? []).some((k) => line.includes(compact(k)))
}

/** 같은 줄에 여러 키워드가 있으면 합계로 잘못 쓸 위험이 큰 쪽(거스름돈·받은 돈·소계)을 먼저 본다 */
export function lineRole(rawLine: string, pack: LocalePack): Role {
  const line = compact(rawLine)
  if (has(line, pack.changeKeywords)) return 'change'
  if (has(line, pack.tenderKeywords)) return 'tender'
  if (has(line, pack.subtotalKeywords)) return 'subtotal'
  if (pack.tip.present && has(line, pack.tip.keywords)) return 'tip'
  if (has(line, pack.excludeKeywords)) return 'exclude'
  if (has(line, pack.taxKeywords)) return 'tax'
  if (has(line, pack.totalKeywords)) return 'total'
  return 'none'
}

/** 통화 코드나 기호로 영수증 통화를 정한다. 기호가 여러 나라에 걸치면($·¥) 기본 통화를 따른다 */
export function detectCurrency(lines: readonly string[], pack: LocalePack, fallback: CurrencyCode): CurrencyCode {
  const text = lines.map((l) => l.normalize('NFKC')).join('\n').toUpperCase()
  const codes = /\b(KRW|JPY|USD|EUR|GBP|TWD|HKD|MOP|CNY|THB|SGD|AUD|CAD|VND|PHP)\b/.exec(text)
  if (codes !== null) return codes[1]!
  if (/NT\$/.test(text)) return 'TWD'
  if (/HK\$/.test(text)) return 'HKD'
  if (/MOP|澳門|澳门/.test(text)) return 'MOP'
  if (/₩|\d\s*원/.test(text)) return 'KRW'
  if (/円/.test(text)) return 'JPY'
  if (/€/.test(text)) return 'EUR'
  if (/£/.test(text)) return 'GBP'
  for (const c of pack.currencies) if (c.code === fallback) return fallback
  return pack.currencies.some((c) => c.code === fallback) || pack.id === 'common' ? fallback : (pack.currencies[0]?.code ?? fallback)
}

/** 합계 후보 점수. 라벨 > 계산 검증 > 반복·기호 > 가장 큰 값 순으로 무게를 둔다 */
export function scoreTotals(lines: readonly string[], pack: LocalePack, currency: CurrencyCode): AmountCandidate[] {
  const roles = lines.map((l) => lineRole(l, pack))
  const perLine = lines.map((l, i) => amountTokens(l, currency, i))
  const byRole = (role: Role): MinorAmount[] => perLine.flatMap((ts, i) => (roles[i] === role ? ts.map((t) => t.amount) : []))
  const excluded = new Set<Role>(['subtotal', 'tax', 'tender', 'change', 'tip', 'exclude'])

  const scores = new Map<MinorAmount, { score: number; reasons: Set<string>; hits: number }>()
  /** add 가 참이면 합계 줄을 못 읽었어도 계산한 값을 후보로 올린다 */
  const bump = (amount: MinorAmount, by: number, reason: string, add = false): void => {
    if (add && !scores.has(amount)) scores.set(amount, { score: 0, reasons: new Set<string>(), hits: 0 })
    const s = scores.get(amount)
    if (s === undefined) return
    s.score += by
    s.reasons.add(reason)
  }

  // 라벨 줄 다음 줄에만 숫자가 있는 경우(OCR 이 열을 나눔)를 위해 합계 라벨 줄 번호를 기억한다
  const totalLabelNext = new Set<number>()
  roles.forEach((r, i) => {
    if (r === 'total' && perLine[i]!.length === 0) totalLabelNext.add(i + 1)
  })

  perLine.forEach((tokens, i) => {
    const role = roles[i]!
    for (const t of tokens) {
      const nextOfLabel = totalLabelNext.has(i) && role === 'none'
      if (excluded.has(role)) {
        // 제외 줄의 값은 후보로 세지 않지만, 같은 값이 다른 줄에 있으면 그 후보는 남는다
        continue
      }
      const s = scores.get(t.amount) ?? { score: 0, reasons: new Set<string>(), hits: 0 }
      scores.set(t.amount, s)
      s.hits += 1
      if (role === 'total') {
        s.score += 50
        s.reasons.add('합계 라벨')
      } else if (nextOfLabel) {
        s.score += 40
        s.reasons.add('합계 라벨 다음 줄')
      }
      if (t.symbol) {
        s.score += 8
        s.reasons.add('통화 기호')
      }
      // 위치 — 아래쪽 2/3 에 있는 값을 조금 더 본다(품목·합계는 가게명 아래다)
      if (lines.length > 3 && i >= lines.length / 3) s.score += 2
    }
  })
  // 같은 값이 여러 번 나오면(합계 → 카드 승인 금액) 조금씩 더한다
  for (const s of scores.values()) {
    if (s.hits > 1) {
      s.score += Math.min(3, s.hits - 1) * 6
      s.reasons.add('여러 번 나옴')
    }
  }

  // 계산 검증
  const subtotals = byRole('subtotal')
  const taxes = byRole('tax')
  for (const sub of subtotals) for (const tax of taxes) bump(sub + tax, 30, '소계 + 세금', true)
  const tenders = byRole('tender')
  const changes = byRole('change')
  for (const paid of tenders) for (const change of changes) if (paid > change) bump(paid - change, 30, '받은 돈 − 거스름돈', true)
  if (pack.tip.present) {
    const tips = byRole('tip')
    for (const sub of subtotals) for (const tip of tips) bump(sub + tip, 30, '소계 + 팁')
  }
  // 세금 포함 영수증은 소계가 곧 합계다. 합계 줄을 못 읽었을 때를 위해 소계 값도 후보로 올린다
  for (const sub of subtotals) {
    if (!scores.has(sub)) scores.set(sub, { score: 0, reasons: new Set<string>(), hits: 1 })
    bump(sub, 10, '소계와 같음')
  }
  // 라벨을 못 읽은 받은 돈 − 거스름돈. 받은 돈은 대개 딱 떨어지는 큰 값이다(10,000엔)
  const exp = currencyExponent(currency)
  const round = exp === 0 ? 1000 : 5 * 10 ** exp
  const values = [...scores.keys()]
  const largest = Math.max(...values)
  for (const paid of values) {
    if (paid !== largest || paid % round !== 0 || scores.get(paid)!.reasons.has('합계 라벨')) continue
    for (const change of values) {
      if (change >= paid || !scores.has(paid - change) || paid - change === change) continue
      bump(paid - change, 25, '딱 떨어지는 값 − 다른 값')
      bump(paid, -25, '받은 돈으로 보임')
    }
  }
  // 받은 돈보다 큰 값은 합계가 아니다
  const maxTender = tenders.length > 0 ? Math.max(...tenders) : Infinity
  for (const [amount, s] of scores) if (amount > maxTender && changes.length > 0) s.score -= 40

  // 가장 큰 값 — 라벨을 못 읽어도 합계는 대개 남은 값 중 가장 크다
  const ranked = [...scores.entries()].sort((a, b) => b[0] - a[0])
  if (ranked[0] !== undefined) {
    ranked[0][1].score += 12
    ranked[0][1].reasons.add('가장 큰 값')
  }

  return [...scores.entries()]
    .map(([amount, s]) => ({ amount, score: s.score, reasons: [...s.reasons] }))
    .sort((a, b) => b.score - a.score || b.amount - a.amount)
}

const DATE_TOKEN = /YYYY|YY|MM|DD|EE|M|D/g

interface DateCandidate {
  value: IsoDate
  line: number
}

function isValidDate(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2099 || m < 1 || m > 12 || d < 1) return false
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate()
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** 팩의 날짜 표기를 정규식으로. 토큰은 숫자 묶음, 그 밖의 글자는 앞뒤 공백을 봐준 그 글자다 */
function compileFormat(format: string, pack: LocalePack): { re: RegExp; order: string[] } {
  const order: string[] = []
  let source = ''
  let last = 0
  for (const m of format.matchAll(DATE_TOKEN)) {
    const literal = format.slice(last, m.index)
    if (literal !== '') source += `\\s*${literal.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\s*`
    const tok = m[0]
    order.push(tok)
    if (tok === 'YYYY') source += '(\\d{4})'
    else if (tok === 'YY') source += '(\\d{2})'
    else if (tok === 'EE') {
      const names = (pack.eras ?? []).map((e) => e.name).join('|')
      source += `(${names || '(?!)'})\\s*(\\d{1,2}|元)`
      order.push('EY')
    } else source += '(\\d{1,2})'
    last = m.index + tok.length
  }
  const tail = format.slice(last)
  if (tail !== '') source += `\\s*${tail.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`
  return { re: new RegExp(`(?<!\\d)${source}(?!\\d)`, 'g'), order }
}

export function findDates(lines: readonly string[], pack: LocalePack): DateCandidate[] {
  const out: DateCandidate[] = []
  const seen = new Set<string>()
  const formats = pack.dateFormats.map((f) => compileFormat(f, pack))
  lines.forEach((raw, i) => {
    const line = raw.normalize('NFKC')
    for (const { re, order } of formats) {
      re.lastIndex = 0
      for (const m of line.matchAll(re)) {
        let y = 0
        let mo = 0
        let d = 0
        let era: string | undefined
        order.forEach((tok, k) => {
          const v = m[k + 1] ?? ''
          if (tok === 'YYYY') y = Number(v)
          else if (tok === 'YY') y = 2000 + Number(v)
          else if (tok === 'MM' || tok === 'M') mo = Number(v)
          else if (tok === 'DD' || tok === 'D') d = Number(v)
          else if (tok === 'EE') era = v
          else if (tok === 'EY') {
            const start = (pack.eras ?? []).find((e) => e.name === era)?.startYear ?? 0
            y = start + (v === '元' ? 1 : Number(v)) - 1
          }
        })
        if (!isValidDate(y, mo, d)) continue
        const value = `${y}-${pad(mo)}-${pad(d)}`
        const key = `${i}:${value}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push({ value, line: i })
      }
    }
  })
  return out
}

function pickDate(found: readonly DateCandidate[], range: ParseOptions['dateRange']): ParsedReceipt['date'] {
  if (found.length === 0) return null
  const distinct = [...new Set(found.map((f) => f.value))]
  if (range !== undefined) {
    const inRange = distinct.filter((v) => v >= range.from && v <= range.to)
    if (inRange.length === 1) return { value: inRange[0]!, confidence: 'high' }
    if (inRange.length > 1) return { value: inRange[0]!, confidence: 'low' }
    // 범위 밖이면 연도 숫자를 잘못 읽었을 수 있다(2023 → 2029). 월·일은 두고 여행 연도로 바꿔 본다
    for (const v of distinct) {
      for (const year of new Set([range.from.slice(0, 4), range.to.slice(0, 4)])) {
        const fixed = `${year}${v.slice(4)}`
        if (fixed >= range.from && fixed <= range.to) return { value: fixed, confidence: 'low' }
      }
    }
    return { value: found[0]!.value, confidence: 'low' }
  }
  return { value: found[0]!.value, confidence: distinct.length === 1 ? 'high' : 'low' }
}

/** 날짜가 있는 줄의 시각을 먼저, 없으면 처음 나온 시각 */
export function findTime(lines: readonly string[], dateLine: number | null): ClockTime | null {
  const re = /(?<![\d:])([01]?\d|2[0-3])\s*[:時]\s*([0-5]\d)(?!\d)/
  const order = dateLine === null ? lines.map((_, i) => i) : [dateLine, ...lines.map((_, i) => i).filter((i) => i !== dateLine)]
  for (const i of order) {
    const m = re.exec(lines[i]!.normalize('NFKC'))
    if (m !== null) return `${pad(Number(m[1]))}:${m[2]}`
  }
  return null
}

const MERCHANT_NOISE = /領収|レシート|RECEIPT|영수증|TEL|電話|전화|登録|사업자|WELCOME|いらっしゃいませ|ありがとう|감사|控え|お客様|\d{2,}[-/]\d/i

/** 위쪽 몇 줄에서 글자가 대부분인 첫 줄. jpn 모델이 넣는 글자 사이 공백은 지운다. 신뢰도는 늘 낮게 본다 */
export function findMerchant(lines: readonly string[]): string | null {
  for (const raw of lines.slice(0, 8)) {
    const line = raw.normalize('NFKC').trim()
    if (line === '' || MERCHANT_NOISE.test(line)) continue
    const letters = line.match(/[\p{L}]/gu) ?? []
    const nonSpace = line.replace(/\s/g, '')
    if (letters.length < 2 || letters.length / nonSpace.length < 0.6) continue
    // 한·중·일 글자 사이 공백만 지운다. 영어 단어 사이 공백은 둔다
    const joined = line.replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー])\s+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー])/gu, '')
    return joined.replace(/\s{2,}/g, ' ').slice(0, 60)
  }
  return null
}

export function findPayment(lines: readonly string[], pack: LocalePack): PaymentMethod | null {
  const text = compact(lines.join(' '))
  if (has(text, pack.paymentKeywords.card)) return 'card'
  if (has(text, pack.paymentKeywords.cash) || has(text, pack.tenderKeywords)) return 'cash'
  return null
}

/**
 * OCR 텍스트를 영수증 필드로. 자동 입력은 늘 초안이다 — 사용자가 확인 화면에서 고친다.
 * 합계 신뢰도는 라벨이나 계산 검증이 받쳐 주고 다음 후보와 차이가 날 때만 높다
 */
export function parseReceipt(text: string, pack: LocalePack, options: ParseOptions): ParsedReceipt {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '')
  const currency = detectCurrency(lines, pack, options.defaultCurrency)
  const scored = scoreTotals(lines, pack, currency)
  const best = scored[0]
  let total: ParsedReceipt['total'] = null
  if (best !== undefined) {
    // 다음 줄 라벨은 받은 돈 줄을 잘못 짚을 때가 있어 높은 신뢰도의 근거로 치지 않는다
    const backed = best.reasons.some((r) => r === '합계 라벨' || r === '소계 + 세금' || r === '받은 돈 − 거스름돈' || r === '소계 + 팁')
    const margin = best.score - (scored[1]?.score ?? 0)
    total = { amount: best.amount, confidence: backed && margin >= 15 ? 'high' : 'low' }
  }
  const dates = findDates(lines, pack)
  const date = pickDate(dates, options.dateRange)
  const dateLine = date === null ? null : (dates.find((d) => d.value === date.value)?.line ?? null)
  return {
    currency,
    total,
    candidates: scored.slice(0, 3),
    date,
    time: findTime(lines, dateLine),
    merchant: findMerchant(lines),
    paymentMethod: findPayment(lines, pack),
  }
}
