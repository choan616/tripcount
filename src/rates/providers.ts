// 환율 공급원 호출 — 키 없는 Frankfurter(기본)와, 빌드에 키가 있을 때만 쓰는 ExchangeRate-API. 화면은 getRate() 만 부른다
import type { CurrencyCode, IsoDate } from '../db/schema.ts'

/**
 * 'frankfurter' — 키 없음, 날짜별 조회, 브라우저 직접 호출(CORS 허용). 기본값
 * 'exchangerate-api' — 빌드 때 VITE_EXCHANGERATE_API_KEY 가 있을 때만 고를 수 있다. 오늘 환율만 쓴다
 * 'manual' — 공급원을 부르지 않고 사용자가 친 환율과 캐시만 쓴다
 */
export type RateProvider = 'frankfurter' | 'exchangerate-api' | 'manual'

export interface FetchedRate {
  /** 1 base(주 단위) = rate quote(주 단위). 1엔 = 9.38원이면 9.38 */
  rate: number
  /** 공급원이 이 값을 낸 날 */
  date: IsoDate
}

export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>

const TIMEOUT_MS = 8000

/**
 * 빌드 때 들어간 키. 정적 사이트라 이 값은 배포된 JS 에 그대로 보인다(context-notes 참고).
 * 키를 읽는 곳은 여기 하나다. 로그나 화면에 찍지 않는다
 */
export function buildTimeApiKey(): string | null {
  const key = (import.meta.env.VITE_EXCHANGERATE_API_KEY as string | undefined)?.trim() ?? ''
  return key === '' ? null : key
}

async function getJson(fetchImpl: FetchLike, url: string): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetchImpl(url, { signal: controller.signal })
    if (!res.ok) throw new Error('환율 공급원이 응답하지 않았어요')
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

function positive(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0
}

/**
 * Frankfurter v2. 응답은 [{ date, base, quote, rate }] 배열이다(2026-12 확인).
 * date 를 주면 그날 값, 안 주면 최신. 미래 날짜는 공급원에 값이 없으니 최신을 받는다
 */
export async function fetchFrankfurter(
  fetchImpl: FetchLike,
  base: CurrencyCode,
  quote: CurrencyCode,
  date: IsoDate | null,
): Promise<FetchedRate> {
  const params = new URLSearchParams({ base, quotes: quote })
  if (date !== null) params.set('date', date)
  const body = await getJson(fetchImpl, `https://api.frankfurter.dev/v2/rates?${params.toString()}`)
  const rows = Array.isArray(body) ? (body as Array<Record<string, unknown>>) : []
  const row = rows.find((r) => r.quote === quote)
  if (row === undefined || !positive(row.rate) || typeof row.date !== 'string') throw new Error(`${base}→${quote} 환율이 없어요`)
  return { rate: row.rate, date: row.date }
}

/**
 * ExchangeRate-API 키 경로. pair 요청의 conversion_rate 를 읽는다.
 * 무료 키는 과거 날짜를 못 주므로 오늘 환율만 이걸로 받는다(호출하는 쪽이 고른다)
 */
export async function fetchExchangeRateApi(
  fetchImpl: FetchLike,
  apiKey: string,
  base: CurrencyCode,
  quote: CurrencyCode,
  today: IsoDate,
): Promise<FetchedRate> {
  const url = `https://v6.exchangerate-api.com/v6/${encodeURIComponent(apiKey)}/pair/${base}/${quote}`
  const body = (await getJson(fetchImpl, url)) as Record<string, unknown> | null
  if (body === null || body.result !== 'success' || !positive(body.conversion_rate)) throw new Error(`${base}→${quote} 환율이 없어요`)
  return { rate: body.conversion_rate, date: today }
}
