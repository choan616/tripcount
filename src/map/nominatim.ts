// S4 '위치 찾기' — 장소 이름을 Nominatim(OSM)으로 한 번 찾아 좌표 후보로 바꾼다 (v1-2, D-54)
/**
 * 공식 문서(nominatim.org/release-docs/5.0/api/Search, 2026-12 확인): `GET /search?q=…&format=jsonv2`,
 * countrycodes 는 ISO 3166-1 alpha-2 쉼표 목록(엄격한 거르기), limit 은 기본 10·최대 40.
 * jsonv2 의 lat·lon 은 문자열이다. 사용 정책: 1초 1회까지, 글자마다 검색(자동완성) 금지, 출처 표기.
 * 그래서 버튼을 누를 때만 부르고, 같은 검색어는 메모리에 담아 다시 부르지 않고, 앞 요청과 1초를 띄운다
 */
export const NOMINATIM_SEARCH = 'https://nominatim.openstreetmap.org/search'
export const MAX_RESULTS = 5
/** 연결이 끊겨 실패하면 이만큼 기다렸다 한 번 더 한다 */
const RETRY_MS = 1500

export interface LatLng {
  lat: number
  lng: number
}

export interface PlaceCandidate extends LatLng {
  /** 짧은 이름. 없으면 주소 첫 마디 */
  name: string
  /** 나머지 주소(이름 뺀 display_name) */
  address: string
}

/** [[서, 남], [동, 북]] */
export type SearchBox = [[number, number], [number, number]]

/**
 * near 가 있으면 viewbox 로 넘겨 그 근처 결과를 먼저 보인다(공식 문서: viewbox 는 boost 라 순서만 바꾸고, bounded=1 일 때만 거른다).
 * 여기서는 bounded 를 주지 않아 상자 밖 결과도 그대로 나온다
 */
export interface SearchOptions {
  /** 기본 5 */
  limit?: number
  /** near 를 거르는 상자로 쓴다(근처 분류 찾기, D-126). 공식 문서: bounded=1 이고 상자가 충분히 작으면 '[cafe]' 같은 분류만으로 찾을 수 있다 */
  bounded?: boolean
}

export function searchUrl(query: string, countries: readonly string[], near: SearchBox | null = null, opts: SearchOptions = {}): string {
  const params = new URLSearchParams({ q: query.trim(), format: 'jsonv2', limit: String(opts.limit ?? MAX_RESULTS), 'accept-language': 'ko,ja,en' })
  const codes = countries.filter((c) => /^[A-Za-z]{2}$/.test(c)).map((c) => c.toLowerCase())
  if (codes.length > 0) params.set('countrycodes', codes.join(','))
  if (near !== null) params.set('viewbox', [near[0][0], near[0][1], near[1][0], near[1][1]].map((v) => v.toFixed(4)).join(','))
  if (near !== null && opts.bounded === true) params.set('bounded', '1')
  return `${NOMINATIM_SEARCH}?${params.toString()}`
}

/** 응답(jsonv2 배열)을 후보로 바꾼다. 좌표가 숫자로 안 읽히는 항목은 버린다 */
export function parseResults(body: unknown, max = MAX_RESULTS): PlaceCandidate[] {
  if (!Array.isArray(body)) return []
  const out: PlaceCandidate[] = []
  for (const raw of body) {
    if (raw === null || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const lat = Number(r.lat)
    const lng = Number(r.lon)
    if (!isValidLatLng({ lat, lng })) continue
    const display = typeof r.display_name === 'string' ? r.display_name.trim() : ''
    const parts = display === '' ? [] : display.split(',').map((p) => p.trim())
    const name = typeof r.name === 'string' && r.name.trim() !== '' ? r.name.trim() : (parts[0] ?? '')
    const rest = parts[0] === name ? parts.slice(1) : parts
    out.push({ name: name === '' ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : name, address: rest.join(', '), lat, lng })
    if (out.length === max) break
  }
  return out
}

export function isValidLatLng(p: { lat: number; lng: number }): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>

/**
 * 검색기. 같은 URL 은 담아 둔 결과를 돌려주고, 새 요청은 앞 요청과 1초 이상 띄운다.
 * fetch·시계·기다리기를 넘겨받아 테스트에서 바꿔 끼운다
 */
export function createPlaceSearch(deps: { fetch?: Fetch; now?: () => number; sleep?: (ms: number) => Promise<void> } = {}) {
  const doFetch = deps.fetch ?? ((url, init) => fetch(url, init))
  const now = deps.now ?? (() => Date.now())
  const sleep = deps.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)))
  const cache = new Map<string, PlaceCandidate[]>()
  let last = Number.NEGATIVE_INFINITY

  return async function search(query: string, countries: readonly string[], near: SearchBox | null = null, opts: SearchOptions = {}): Promise<PlaceCandidate[]> {
    if (query.trim() === '') return []
    const url = searchUrl(query, countries, near, opts)
    const hit = cache.get(url)
    if (hit !== undefined) return hit
    const wait = last + 1000 - now()
    if (wait > 0) await sleep(wait)
    last = now()
    let res: Response
    try {
      res = await doFetch(url, { headers: { Accept: 'application/json' } })
    } catch {
      // 휴대폰 망이 잠깐 끊기면 fetch 가 던진다(사파리 'Load failed'). 한 번만 더 해 본다
      await sleep(RETRY_MS)
      last = now()
      try {
        res = await doFetch(url, { headers: { Accept: 'application/json' } })
      } catch (e) {
        throw new Error(`검색 서버에 닿지 못했어요. 잠시 뒤 다시 눌러 주세요 (${e instanceof Error ? e.message : String(e)})`)
      }
    }
    if (!res.ok) throw new Error(`위치 검색이 응답하지 않았어요 (${res.status})`)
    const results = parseResults(await res.json(), opts.limit ?? MAX_RESULTS)
    cache.set(url, results)
    return results
  }
}
