// 장소 검색어 바꿔 보기 — 좌표 붙여넣기 읽기, 결과가 없을 때 '본점' 빼기·로마자·가타카나로 다시 찾을 말 만들기 (D-126)
import { isValidLatLng, type LatLng, type PlaceCandidate, type SearchBox } from './nominatim.ts'

function pair(lat: string | undefined, lng: string | undefined): LatLng | null {
  if (lat === undefined || lng === undefined) return null
  const p = { lat: Number(lat), lng: Number(lng) }
  return isValidLatLng(p) ? p : null
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

const GOOGLE_MAP_URL = /https?:\/\/(www\.)?google\.[a-z.]+\/maps|https?:\/\/maps\.google\./i

/**
 * 구글 지도 주소에서 장소 자리를 읽는다(D-127·131). 주소 모양은 공식 문서가 아니라 실제 주소를 보고 맞췄다.
 * 장소 자리인 '!3d위도!4d경도'를 먼저, 장소 화면 주소(/maps/place/…)면 '@위도,경도', query·q 에 좌표가 있으면 그것.
 * 검색·길찾기 화면(/maps/search/… 등)의 '@'는 그때 보고 있던 화면 가운데라(앞서 본 곳일 수 있다) 쓰지 않는다
 */
function googleMapCoords(t: string): LatLng | null {
  const place = /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(t)
  const fromPlace = pair(place?.[1], place?.[2])
  if (fromPlace !== null) return fromPlace
  if (/\/maps\/place\//.test(t)) {
    const at = /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(t)
    const fromAt = pair(at?.[1], at?.[2])
    if (fromAt !== null) return fromAt
  }
  const q = /[?&](?:query|q|ll)=(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(t)
  return pair(q?.[1], q?.[2])
}

/**
 * '34.6826, 135.1867' 처럼 위도, 경도 순 소수 한 쌍을 읽는다. 어느 지도에서 복사했든 받는다.
 * 구글 지도 주소면 googleMapCoords 만 따른다(검색 화면 주소의 화면 가운데를 장소로 잘못 읽지 않게).
 * 앞뒤에 다른 글이 있어도 첫 쌍을 읽는다. 둘 다 소수점이 있어야 한다 — '5-5' 같은 번지와 헷갈리지 않게
 */
export function parseCoords(text: string): LatLng | null {
  const t = decoded(text)
  if (GOOGLE_MAP_URL.test(t)) return googleMapCoords(t)
  const m = /(-?\d{1,2}\.\d+)\s*[,，\s]\s*(-?\d{1,3}\.\d+)/.exec(t)
  return pair(m?.[1], m?.[2])
}

/** 구글 지도 검색 화면 주소(/maps/search/검색어/…)의 검색어. 장소 위치는 없다 */
export function searchTermFromMapLink(url: string): string | null {
  const m = /\/maps\/search\/([^/?#@]+)/.exec(url)
  if (m === null) return null
  const term = decoded(m[1]!.replace(/\+/g, ' ')).trim()
  return term === '' ? null : term.slice(0, 100)
}

/**
 * 구글 지도 공유 단축 링크(maps.app.goo.gl/…, goo.gl/maps/…)는 넘겨주는 주소를 브라우저 앱이 읽을 수 없다(다른 사이트 응답).
 * 붙여 넣으면 사파리에서 한 번 열어 바뀐 긴 주소를 복사해 달라고 안내한다
 */
export function isShortMapLink(text: string): boolean {
  return /(^|\/\/|\s)(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(text.trim())
}

/** 가게 이름 끝에 붙는 말 — 빼면 OSM 이름과 맞을 때가 있다 */
const SUFFIXES = ['본점', '지점', '매장', '가게', '점']

/** 한국어로 적은 일반 낱말 → 영어(OSM 의 영어 이름 name:en 과 맞추려고) */
const GENERIC_EN: Record<string, string> = {
  역: 'station',
  공원: 'park',
  파크: 'park',
  신사: 'shrine',
  절: 'temple',
  성: 'castle',
  시장: 'market',
  타워: 'tower',
  항구: 'port',
  다리: 'bridge',
  박물관: 'museum',
  미술관: 'museum',
  호텔: 'hotel',
  공항: 'airport',
  동물원: 'zoo',
  수족관: 'aquarium',
}

const HANGUL = /[\uAC00-\uD7A3]/

/** '로바타 본점' → '로바타'. 바뀌지 않으면 null */
export function stripSuffix(q: string): string | null {
  const t = q.trim()
  for (const s of SUFFIXES) {
    if (t.length > s.length + 1 && t.endsWith(s)) {
      const out = t.slice(0, -s.length).trim()
      if (out !== '' && out !== t) return out
    }
  }
  return null
}

// 초성·중성·종성 (유니코드 한글 음절 순서)
const L = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h']
const V = ['a', 'e', 'ya', 'ye', 'o', 'e', 'yo', 'ye', 'o', 'wa', 'we', 'e', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'u', 'i', 'i']
const T = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'r', 'k', 'm', 'r', 'r', 'r', 'p', 'r', 'm', 'p', 'p', 't', 't', 'n', 't', 't', 'k', 't', 'p', 't']

interface Syl {
  c: string
  v: string
  /** 중성 ㅡ(츠·쓰 를 tsu 로 읽으려고) */
  eu: boolean
  t: string
}

function syllables(word: string): Syl[] | null {
  const out: Syl[] = []
  for (const ch of word) {
    const code = ch.charCodeAt(0) - 0xac00
    if (code < 0 || code > 11171) return null
    const vi = Math.floor((code % 588) / 28)
    out.push({ c: L[Math.floor(code / 588)]!, v: V[vi]!, eu: vi === 18, t: T[code % 28]! })
  }
  return out
}

/**
 * 한국어 일본어 표기(외래어 표기법)를 헵번식 로마자로 대강 되돌린다. 산노미야 → sannomiya, 기타노 → kitano, 이쿠타 → ikuta.
 * 첫소리 ㄱ·ㄷ·ㅈ 은 일본어 k·t·ch, 가운데 ㄱ·ㄷ·ㅈ 는 g·d·j 로 읽는다(고베 kobe, 나고야 nagoya).
 * 긴소리는 한국어 표기에 없어 뺀 채로 나온다 — Nominatim 은 ū·ō 같은 장음 부호를 무시하고 맞춘다
 */
export function hangulToRomaji(word: string): string | null {
  const syls = syllables(word)
  if (syls === null || syls.length === 0) return null
  let out = ''
  syls.forEach((s, i) => {
    let c = s.c
    if (i === 0 && c === 'g') c = 'k'
    else if (i === 0 && c === 'd') c = 't'
    else if (i === 0 && c === 'j') c = 'ch'
    if (c === 'kk') c = 'k'
    else if (c === 'tt') c = 't'
    else if (c === 'pp') c = 'p'
    else if (c === 'jj') c = 'ch'
    let v = s.v
    let syl: string
    if ((c === 'ss' || c === 'ch') && s.eu) syl = 'tsu'
    else if (c === 'ss') syl = `s${v}`
    else if (c === 's' && v === 'i') syl = 'shi'
    else if (c === 's' && v.startsWith('y')) syl = `sh${v.slice(1)}`
    else if ((c === 'ch' || c === 'j') && v === 'i') syl = c === 'j' ? 'ji' : 'chi'
    else if (c === 'h' && v === 'u') syl = 'fu'
    else if (c === 'j' || c === 'ch') {
      if (v.startsWith('y')) v = v.slice(1)
      syl = c + v
    } else syl = c + v
    out += syl
    if (s.t === 'n' || s.t === 'm') out += 'n'
    else if (s.t !== '') {
      // 받침 ㅅ·ㄱ 등은 일본어 촉음(っ) — 다음 자음을 겹친다. 다음이 모음이면 버린다
      const next = syls[i + 1]
      if (next !== undefined && next.c !== '') out += '\u0000'
    }
  })
  return out.replace(/\u0000(ch|[a-z])/g, (_, x: string) => (x === 'ch' ? 'tch' : x[0] + x)).replace(/\u0000/g, '')
}

const KANA: Record<string, string> = {
  a: 'ア', i: 'イ', u: 'ウ', e: 'エ', o: 'オ',
  ka: 'カ', ki: 'キ', ku: 'ク', ke: 'ケ', ko: 'コ', ga: 'ガ', gi: 'ギ', gu: 'グ', ge: 'ゲ', go: 'ゴ',
  sa: 'サ', shi: 'シ', su: 'ス', se: 'セ', so: 'ソ', za: 'ザ', ji: 'ジ', zu: 'ズ', ze: 'ゼ', zo: 'ゾ',
  ta: 'タ', chi: 'チ', tsu: 'ツ', te: 'テ', to: 'ト', da: 'ダ', de: 'デ', do: 'ド', ti: 'ティ', di: 'ディ', tu: 'トゥ', du: 'ドゥ',
  na: 'ナ', ni: 'ニ', nu: 'ヌ', ne: 'ネ', no: 'ノ',
  ha: 'ハ', hi: 'ヒ', fu: 'フ', he: 'ヘ', ho: 'ホ', ba: 'バ', bi: 'ビ', bu: 'ブ', be: 'ベ', bo: 'ボ', pa: 'パ', pi: 'ピ', pu: 'プ', pe: 'ペ', po: 'ポ',
  ma: 'マ', mi: 'ミ', mu: 'ム', me: 'メ', mo: 'モ',
  ya: 'ヤ', yu: 'ユ', yo: 'ヨ', ye: 'イェ',
  ra: 'ラ', ri: 'リ', ru: 'ル', re: 'レ', ro: 'ロ',
  wa: 'ワ', wo: 'ウォ', wi: 'ウィ', we: 'ウェ',
  cha: 'チャ', chu: 'チュ', cho: 'チョ', che: 'チェ', ja: 'ジャ', ju: 'ジュ', jo: 'ジョ', je: 'ジェ',
  sha: 'シャ', shu: 'シュ', sho: 'ショ',
  kya: 'キャ', kyu: 'キュ', kyo: 'キョ', gya: 'ギャ', gyu: 'ギュ', gyo: 'ギョ', nya: 'ニャ', nyu: 'ニュ', nyo: 'ニョ',
  hya: 'ヒャ', hyu: 'ヒュ', hyo: 'ヒョ', bya: 'ビャ', byu: 'ビュ', byo: 'ビョ', pya: 'ピャ', pyu: 'ピュ', pyo: 'ピョ',
  mya: 'ミャ', myu: 'ミュ', myo: 'ミョ', rya: 'リャ', ryu: 'リュ', ryo: 'リョ',
}

/** 로마자 → 가타카나. 못 바꾸는 글자가 있으면 null. 긴소리(ー)는 한국어 표기에 없어 넣지 못한다 */
export function romajiToKatakana(romaji: string): string | null {
  let out = ''
  let i = 0
  const s = romaji
  while (i < s.length) {
    const ch = s[i]!
    // 같은 자음 둘(n 빼고)은 촉음
    if (ch !== 'n' && /[bcdfghjkmprstwz]/.test(ch) && s[i + 1] === ch) {
      out += 'ッ'
      i += 1
      continue
    }
    if (ch === 'n' && (i + 1 === s.length || !/[aiueoy]/.test(s[i + 1]!))) {
      out += 'ン'
      i += 1
      continue
    }
    let hit = false
    for (const len of [3, 2, 1]) {
      const kana = KANA[s.slice(i, i + len)]
      if (kana !== undefined) {
        out += kana
        i += len
        hit = true
        break
      }
    }
    if (!hit) return null
  }
  return out
}

/** 한글 끝에 붙은 일반 낱말을 뗀다. 산노미야역 → ['산노미야', 'station'] */
function splitGeneric(word: string): [string, string | null] {
  for (const [ko, en] of Object.entries(GENERIC_EN)) {
    if (word.length > ko.length + 1 && word.endsWith(ko)) return [word.slice(0, -ko.length), en]
  }
  return [word, null]
}

/** 낱말 하나 → 로마자. 일반 낱말이면 영어로, 한글 끝에 붙은 일반 낱말(산노미야역)은 떼어 영어로 */
function wordToLatin(word: string): string | null {
  const en = GENERIC_EN[word]
  if (en !== undefined) return en
  if (!HANGUL.test(word)) return word
  const [head, tail] = splitGeneric(word)
  const r = hangulToRomaji(head)
  if (r === null) return null
  return tail === null ? r : `${r} ${tail}`
}

/**
 * 결과가 없을 때 차례로 다시 찾을 말. 처음 말은 빼고, 같은 말은 한 번만, 많아야 3개(Nominatim 은 1초 1회라 하나에 1초씩 더 걸린다).
 * 순서: 끝말 빼기 → 로마자(일반 낱말은 영어) → 가타카나(일반 낱말 뺀 고유 이름만)
 */
export function retryQueries(query: string): string[] {
  const q = query.trim().replace(/\s+/g, ' ')
  const out: string[] = []
  const push = (s: string | null): void => {
    if (s !== null && s !== '' && s !== q && !out.includes(s)) out.push(s)
  }
  const base = stripSuffix(q) ?? q
  push(base === q ? null : base)
  if (HANGUL.test(base)) {
    const words = base.split(' ')
    const latin = words.map(wordToLatin)
    if (latin.every((w) => w !== null)) push(latin.join(' '))
    const names = words.filter((w) => GENERIC_EN[w] === undefined && HANGUL.test(w))
    const kana = names.map((w) => {
      const r = hangulToRomaji(splitGeneric(w)[0])
      return r === null ? null : romajiToKatakana(r)
    })
    if (names.length > 0 && kana.every((k) => k !== null)) push(kana.join(''))
  }
  return out.slice(0, 3)
}

export type PlaceSearchFn = (query: string, countries: readonly string[], near: SearchBox | null) => Promise<PlaceCandidate[]>

export type SmartResult =
  | { kind: 'coords'; point: LatLng }
  /** 구글 지도 단축 링크 — 검색하지 않고 긴 주소를 붙여 넣으라고 안내한다 */
  | { kind: 'shortLink' }
  /** usedQuery 는 결과를 낸 말. 처음 말과 다르면 화면에 '…(으)로 찾았어요'를 보인다 */
  | { kind: 'places'; results: PlaceCandidate[]; usedQuery: string; tried: string[] }

/**
 * 좌표를 붙여 넣었으면 검색하지 않고 그 점을, 아니면 검색하고 결과가 없을 때만 retryQueries 를 차례로 찾는다.
 * onRetry 는 다시 찾기를 시작할 때 화면에 '다른 이름으로 찾는 중…'을 띄우려고 부른다
 */
export async function smartSearch(
  search: PlaceSearchFn,
  query: string,
  countries: readonly string[],
  near: SearchBox | null,
  onRetry?: (q: string) => void,
): Promise<SmartResult> {
  const point = parseCoords(query)
  if (point !== null) return { kind: 'coords', point }
  if (isShortMapLink(query)) return { kind: 'shortLink' }
  const q = query.trim()
  const tried = [q]
  let results = await search(q, countries, near)
  if (results.length > 0) return { kind: 'places', results, usedQuery: q, tried }
  for (const next of retryQueries(q)) {
    onRetry?.(next)
    tried.push(next)
    results = await search(next, countries, near)
    if (results.length > 0) return { kind: 'places', results, usedQuery: next, tried }
  }
  return { kind: 'places', results: [], usedQuery: q, tried }
}

/** 장소 이름 뒤 주소로 볼 낱말 — 숫자가 든 낱말부터 뒤는 번지·층·우편번호다 */
const BUILDING = /(ビル|ビルディング|ﾋﾞﾙ|빌딩|Bldg\.?|Building)$/i

/**
 * 구글 지도 긴 주소의 place/ 뒤 이름. 공유 주소는 '이름+주소'가 + 로 이어져 온다
 * ('고베+아카후지+본점+燕京ビル+2階+2+Chome-5-10+Kitanagasadori,+Chuo+Ward,…').
 * 첫 쉼표 앞만 보고, 숫자가 든 첫 낱말부터 버리고, 끝에 남은 건물 이름(…ビル)도 버린다. 이름이 숫자로 시작하면 그대로 둔다
 */
export function placeNameFromMapLink(url: string): string | null {
  const m = /\/maps\/place\/([^/?#]+)/.exec(url)
  if (m === null) return null
  const raw = decoded(m[1]!.replace(/\+/g, ' ')).trim()
  const head = (raw.split(/[,，]/)[0] ?? '').trim()
  const words = head.split(/\s+/).filter(Boolean)
  const cut = words.findIndex((w, i) => i > 0 && /\d/.test(w))
  const kept = cut < 0 ? words : words.slice(0, cut)
  while (kept.length > 1 && BUILDING.test(kept[kept.length - 1]!)) kept.pop()
  const name = kept.join(' ').trim()
  return name === '' ? null : name.slice(0, 100)
}

export type MapPaste =
  /** url 은 읽은 주소의 앞부분(안내에 보여 어떤 주소를 받았는지 알게 한다) */
  | { kind: 'coords'; coords: LatLng; name: string | null; url: string }
  /** 구글 지도 주소지만 장소 자리가 없다(검색 화면 등). name 은 검색어 */
  | { kind: 'noPlace'; name: string | null; url: string }
  /** 단축 링크 — 좌표를 못 읽는다. name 은 링크 앞뒤에 같이 복사된 글(가게 이름일 때가 많다) */
  | { kind: 'short'; name: string | null }

/** 'google.com/maps/search/라멘…' 처럼 앞 40자 */
function urlHead(url: string): string {
  const t = decoded(url).replace(/^https?:\/\/(www\.)?/, '')
  return t.length > 40 ? `${t.slice(0, 40)}…` : t
}

const LONG_MAP = /^https?:\/\/(www\.)?google\.[a-z.]+\/maps|^https?:\/\/maps\.google\./i

/**
 * 장소 칸에 붙여 넣은 글에 구글 지도 주소가 있으면 읽는다(D-128·130). 장소 칸은 100자라 붙이는 순간 잘리기 전에 읽는다.
 * 주소가 글 가운데 있어도(앱에서 '이름 + 링크'로 복사된 경우) 찾는다. 구글 지도 주소가 없으면 null — 보통 글처럼 붙는다
 */
export function parseMapPaste(text: string): MapPaste | null {
  const urls = text.match(/https?:\/\/\S+/g) ?? []
  const rest = (url: string): string | null => {
    const r = text.replace(url, ' ').replace(/\s+/g, ' ').trim()
    return r === '' ? null : r.slice(0, 100)
  }
  for (const url of urls) {
    if (!LONG_MAP.test(url)) continue
    const coords = parseCoords(url)
    if (coords !== null) return { kind: 'coords', coords, name: placeNameFromMapLink(url) ?? rest(url), url: urlHead(url) }
  }
  for (const url of urls) if (isShortMapLink(url)) return { kind: 'short', name: rest(url) }
  for (const url of urls) if (LONG_MAP.test(url)) return { kind: 'noPlace', name: searchTermFromMapLink(url) ?? rest(url), url: urlHead(url) }
  return null
}
