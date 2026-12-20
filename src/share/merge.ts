// 공유 여행 기록 합치기 — 기록마다 나중에 고친 쪽을 따르는 병합 규칙. 드라이브·DB 와 무관한 순수 함수만 둔다 (D-47)
//
// 기기마다 여행 전체 사본을 들고, 기록(여행·일정·지출·사용자 분류·준비물) 하나하나에 '고친 시각 t'와 '고친 기기 d'를 붙인다.
// 합칠 때는 키마다 (t, d) 가 큰 쪽을 고른다. 지운 기록은 지운 표시(deleted)로 남겨 다른 기기에서 되살아나지 않게 한다.
// 이 병합은 순서·횟수와 무관하게 같은 결과를 내므로, 두 기기가 동시에 파일을 덮어써 한쪽 내용이 빠져도
// 빠진 쪽 기기가 다음에 맞출 때 자기 사본에서 다시 넣는다.

export type RecordKind = 'trip' | 'schedule' | 'expense' | 'category' | 'checklist' | 'checklistGroup' | 'place'

export interface SharedEntry {
  kind: RecordKind
  id: string
  /** 고친 시각(ms). 기기 시계가 늦어도 이미 본 값보다 커지게 매긴다 (nextClock) */
  t: number
  /** 고친 기기 id. t 가 같을 때 순서를 정한다 */
  d: string
  deleted?: true
  /** 지운 표시에는 없다 */
  data?: unknown
}

export type Entries = Record<string, SharedEntry>

/** 이 기기가 마지막으로 맞춘 상태. 내용은 두지 않고 지문(h)과 꼬리표만 둔다 */
export interface BaseEntry {
  t: number
  d: string
  deleted?: true
  h?: string
}

export type BaseEntries = Record<string, BaseEntry>

export interface LocalRecord {
  kind: RecordKind
  id: string
  data: unknown
}

export function entryKey(kind: RecordKind, id: string): string {
  return `${kind}:${id}`
}

/** 키 순서와 무관한 JSON. 같은 내용이면 같은 문자열이 나와야 지문이 맞는다 */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`
}

/** 내용 지문. 바뀌었는지만 보면 되므로 짧은 53비트 해시(cyrb53)로 충분하다 */
export function fingerprint(data: unknown): string {
  const str = stableStringify(data)
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/** a 가 b 보다 나중이면 양수. 시각이 같으면 기기 id 로 정한다 — 두 기기가 같은 답을 내야 한다 */
export function compareEntries(a: Pick<SharedEntry, 't' | 'd'>, b: Pick<SharedEntry, 't' | 'd'>): number {
  if (a.t !== b.t) return a.t - b.t
  return a.d < b.d ? -1 : a.d > b.d ? 1 : 0
}

/** 지금까지 본 가장 큰 시각. 이보다 큰 값으로 새 변경을 매긴다 */
export function maxClock(...lists: readonly Record<string, { t: number }>[]): number {
  let max = 0
  for (const list of lists) for (const e of Object.values(list)) if (e.t > max) max = e.t
  return max
}

/** 새 변경의 시각. 기기 시계가 다른 기기보다 늦어도 이미 본 변경보다 나중으로 매겨진다 */
export function nextClock(now: number, seen: number): number {
  return Math.max(now, seen + 1)
}

/**
 * 이 기기의 현재 기록을 꼬리표 붙은 항목으로 바꾼다.
 * 마지막으로 맞춘 뒤 내용이 그대로인 기록은 그때 꼬리표를 그대로 쓰고, 바뀌었거나 새로 생긴 기록은 clock 으로 새로 매긴다.
 * 맞춘 뒤 이 기기에서 사라진 기록은 지운 표시가 된다. 분류는 예외로 지운 표시를 만들지 않는다 — 공유에서는 분류를 더하거나 고치기만 한다
 */
export function localEntries(current: readonly LocalRecord[], base: BaseEntries, clock: number, deviceId: string): Entries {
  const out: Entries = {}
  for (const record of current) {
    const key = entryKey(record.kind, record.id)
    const prev = base[key]
    const h = fingerprint(record.data)
    out[key] =
      prev !== undefined && prev.deleted !== true && prev.h === h
        ? { kind: record.kind, id: record.id, t: prev.t, d: prev.d, data: record.data }
        : { kind: record.kind, id: record.id, t: clock, d: deviceId, data: record.data }
  }
  for (const [key, prev] of Object.entries(base)) {
    if (key in out) continue
    const [kind, ...rest] = key.split(':') as [RecordKind, ...string[]]
    if (kind === 'category') continue
    const id = rest.join(':')
    out[key] = prev.deleted === true ? { kind, id, t: prev.t, d: prev.d, deleted: true } : { kind, id, t: clock, d: deviceId, deleted: true }
  }
  return out
}

/** 키마다 나중 것을 고른다. 교환·결합·멱등이라 어느 순서로 몇 번 합쳐도 같다 */
export function mergeEntries(a: Entries, b: Entries): Entries {
  const out: Entries = { ...a }
  for (const [key, entry] of Object.entries(b)) {
    const mine = out[key]
    if (mine === undefined || compareEntries(entry, mine) > 0) out[key] = entry
  }
  return out
}

/** 합친 결과를 다음 맞추기의 기준으로 줄인다 */
export function toBase(entries: Entries): BaseEntries {
  const out: BaseEntries = {}
  for (const [key, e] of Object.entries(entries)) {
    out[key] = e.deleted === true ? { t: e.t, d: e.d, deleted: true } : { t: e.t, d: e.d, h: fingerprint(e.data) }
  }
  return out
}

/** 두 항목 묶음이 꼬리표까지 같은지. 같으면 드라이브에 다시 쓸 필요가 없다 */
export function sameEntries(a: Entries, b: Entries): boolean {
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  return ka.every((k) => {
    const x = a[k]!
    const y = b[k]
    return y !== undefined && x.t === y.t && x.d === y.d && x.deleted === y.deleted
  })
}
