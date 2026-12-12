// getRate — 지출 날짜의 환율을 캐시 → 공급원 → 마지막 캐시 순으로 찾는다. 못 찾으면 null 이고 화면이 직접 입력을 받는다 (F-12)
import type { TripCountDatabase } from '../db/index.ts'
import type { CurrencyCode, ExchangeRate, IsoDate } from '../db/schema.ts'
import { buildTimeApiKey, fetchExchangeRateApi, fetchFrankfurter, type FetchLike, type RateProvider } from './providers.ts'

const PROVIDER_KEY = 'rateProvider'

export interface FoundRate {
  rate: number
  /** 이 환율이 나온 날. stale 이면 지출 날짜와 다르다 */
  date: IsoDate
  source: ExchangeRate['source']
  /** 그날 값이 없어 다른 날의 캐시를 썼다(오프라인) */
  stale: boolean
}

export interface RateOptions {
  provider: RateProvider
  today: IsoDate
  fetchImpl?: FetchLike
  apiKey?: string | null
  /** navigator.onLine. false 면 공급원을 부르지 않는다 */
  online?: boolean
}

/** 설정에 저장한 공급원. 키 경로를 골랐는데 빌드에 키가 없으면 기본값으로 돌아간다 */
export async function loadRateProvider(db: TripCountDatabase, apiKey: string | null = buildTimeApiKey()): Promise<RateProvider> {
  const saved = (await db.get('settings', PROVIDER_KEY))?.value
  if (saved === 'manual') return 'manual'
  if (saved === 'exchangerate-api' && apiKey !== null) return 'exchangerate-api'
  return 'frankfurter'
}

export async function saveRateProvider(db: TripCountDatabase, provider: RateProvider): Promise<void> {
  await db.put('settings', { key: PROVIDER_KEY, value: provider })
}

/** 사용자가 친 환율을 그날 값으로 남긴다. 같은 날 같은 통화쌍은 덮어쓴다 */
export async function saveManualRate(db: TripCountDatabase, date: IsoDate, base: CurrencyCode, quote: CurrencyCode, rate: number): Promise<void> {
  await db.put('exchangeRates', { date, base, quote, rate, source: 'manual' })
}

/** 같은 통화쌍의 캐시 중 date 에 가장 가까운 것. 앞선 날을 먼저 본다(그날 이전에 알 수 있던 값) */
async function nearestCached(db: TripCountDatabase, date: IsoDate, base: CurrencyCode, quote: CurrencyCode): Promise<ExchangeRate | null> {
  const all = (await db.getAll('exchangeRates')).filter((r) => r.base === base && r.quote === quote)
  if (all.length === 0) return null
  const before = all.filter((r) => r.date <= date).sort((a, b) => (a.date < b.date ? 1 : -1))
  if (before[0] !== undefined) return before[0]
  return all.sort((a, b) => (a.date < b.date ? -1 : 1))[0]!
}

export async function getRate(
  db: TripCountDatabase,
  date: IsoDate,
  base: CurrencyCode,
  quote: CurrencyCode,
  options: RateOptions,
): Promise<FoundRate | null> {
  if (base === quote) return { rate: 1, date, source: 'api', stale: false }

  const exact = await db.get('exchangeRates', [date, base, quote])
  if (exact !== undefined) return { rate: exact.rate, date, source: exact.source, stale: false }

  const fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init))
  if (options.provider !== 'manual' && options.online !== false) {
    try {
      const future = date > options.today
      const key = options.apiKey === undefined ? buildTimeApiKey() : options.apiKey
      // 키 경로는 오늘 환율만 준다. 지난 날짜는 키가 있어도 Frankfurter 로 받는다
      const fetched =
        options.provider === 'exchangerate-api' && key !== null && date >= options.today
          ? await fetchExchangeRateApi(fetchImpl, key, base, quote, options.today)
          : await fetchFrankfurter(fetchImpl, base, quote, future ? null : date)
      // 지난 날짜는 요청한 날로 둔다(공급원이 주말에 직전 값을 줘도 그날 쓴 환율이다). 미래는 실제 값의 날짜로
      const savedDate = future ? fetched.date : date
      await db.put('exchangeRates', { date: savedDate, base, quote, rate: fetched.rate, source: 'api' })
      return { rate: fetched.rate, date: savedDate, source: 'api', stale: savedDate !== date }
    } catch {
      // 오프라인·공급원 오류는 아래 캐시로 넘어간다. 화면은 stale 표시로 알린다
    }
  }

  const near = await nearestCached(db, date, base, quote)
  return near === null ? null : { rate: near.rate, date: near.date, source: near.source, stale: true }
}
