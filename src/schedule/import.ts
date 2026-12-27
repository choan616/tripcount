// 일정 가져오기 — 붙여 넣은 JSON 을 읽어 이 여행 일정에 더하거나(새 일정) 고칠(같은 일정) 계획을 세운다. DB 와 무관한 순수 함수 (F-03, D-90)
//
// 형식: { "format": "tripcount-schedule", "items": [ { id?, date, startTime?, endTime?, title, place?, lat?, lng?, transit?, tips?, memo? }, … ] }
// - id 가 이 여행의 일정이면 그 일정을 고친다. 없거나 못 찾으면 같은 날·같은 이름 일정을 찾고, 그것도 없으면 새로 더한다.
//   그래서 같은 글을 두 번 붙여 넣어도 일정이 겹치지 않는다.
// - 가져온 날은 붙여 넣은 순서대로 order 를 다시 매기고, 그날 가져오기에 없던 일정은 원래 순서대로 그 뒤에 둔다.
// - 지우는 일은 하지 않는다. 백업 복원처럼 기기 기록을 비우지 않으므로 공유 여행도 바뀐 일정만 맞춰진다.
import type { ClockTime, IsoDate, ScheduleItem } from '../db/schema.ts'
import { sortScheduleItems } from './days.ts'

export const IMPORT_FORMAT = 'tripcount-schedule'

export interface ImportEntry {
  id?: string
  date: IsoDate
  startTime?: ClockTime
  endTime?: ClockTime
  title: string
  place?: string
  lat?: number
  lng?: number
  /** 교통편·알아 둘 것 (D-153) */
  transit?: string
  tips?: string
  memo?: string
}

export type ParseResult = { ok: true; entries: ImportEntry[] } | { ok: false; errors: string[] }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** 글에서 JSON 부분만 꺼낸다. 채팅에서 복사하면 ``` 줄이나 앞뒤 말이 붙어 온다 */
function jsonPart(text: string): string | null {
  const start = text.search(/[[{]/)
  if (start < 0) return null
  const open = text[start]
  const end = text.lastIndexOf(open === '{' ? '}' : ']')
  return end > start ? text.slice(start, end + 1) : null
}

function optString(raw: Record<string, unknown>, key: string, n: number, errors: string[]): string | undefined {
  const v = raw[key]
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v !== 'string') {
    errors.push(`${n}번째 일정: ${key} 는 글자여야 해요`)
    return undefined
  }
  const t = v.trim()
  return t === '' ? undefined : t
}

/** 붙여 넣은 글을 읽고 칸마다 검사한다. 틀린 곳이 하나라도 있으면 아무것도 가져오지 않는다 */
export function parseImport(text: string, range: { min: IsoDate | undefined; max: IsoDate | undefined }): ParseResult {
  const part = jsonPart(text)
  if (part === null) return { ok: false, errors: ['일정 글을 찾지 못했어요. 받은 글을 통째로 붙여 넣어 주세요'] }
  let data: unknown
  try {
    data = JSON.parse(part)
  } catch {
    return { ok: false, errors: ['글이 중간에 잘렸거나 바뀐 것 같아요. 받은 글을 통째로 다시 붙여 넣어 주세요'] }
  }
  const list = Array.isArray(data) ? data : (data as { items?: unknown } | null)?.items
  if (!Array.isArray(list) || list.length === 0) return { ok: false, errors: ['가져올 일정이 없어요'] }

  const errors: string[] = []
  const entries: ImportEntry[] = []
  list.forEach((value, i) => {
    const n = i + 1
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      errors.push(`${n}번째 일정을 읽지 못했어요`)
      return
    }
    const raw = value as Record<string, unknown>
    const title = optString(raw, 'title', n, errors)
    const date = optString(raw, 'date', n, errors)
    if (title === undefined) errors.push(`${n}번째 일정: 이름이 없어요`)
    else if (title.length > 60) errors.push(`${n}번째 일정: 이름은 60자까지예요`)
    if (date === undefined || !DATE.test(date)) {
      errors.push(`${n}번째 일정: 날짜가 YYYY-MM-DD 모양이 아니에요`)
    } else if ((range.min !== undefined && date < range.min) || (range.max !== undefined && date > range.max)) {
      errors.push(`${n}번째 일정: ${date} 는 이 여행 기간 밖이에요`)
    }
    const startTime = optString(raw, 'startTime', n, errors)
    const endTime = optString(raw, 'endTime', n, errors)
    for (const [key, t] of [['시작', startTime], ['끝', endTime]] as const) {
      if (t !== undefined && !TIME.test(t)) errors.push(`${n}번째 일정: ${key} 시간은 14:30 모양이어야 해요`)
    }
    if (startTime === undefined && endTime !== undefined) errors.push(`${n}번째 일정: 끝 시간만 있고 시작 시간이 없어요`)
    if (startTime !== undefined && endTime !== undefined && endTime < startTime) errors.push(`${n}번째 일정: 끝 시간이 시작보다 빨라요`)
    const lat = raw.lat
    const lng = raw.lng
    const hasLat = lat !== undefined && lat !== null
    const hasLng = lng !== undefined && lng !== null
    if (hasLat !== hasLng) errors.push(`${n}번째 일정: 위치는 lat·lng 둘 다 있어야 해요`)
    else if (hasLat && (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180)) {
      errors.push(`${n}번째 일정: 위치 숫자가 맞지 않아요`)
    }
    const entry: ImportEntry = { date: date ?? '', title: title ?? '' }
    const id = optString(raw, 'id', n, errors)
    if (id !== undefined) entry.id = id
    if (startTime !== undefined) entry.startTime = startTime
    if (endTime !== undefined) entry.endTime = endTime
    const place = optString(raw, 'place', n, errors)
    if (place !== undefined) entry.place = place
    if (hasLat && typeof lat === 'number' && typeof lng === 'number') {
      entry.lat = lat
      entry.lng = lng
    }
    const transit = optString(raw, 'transit', n, errors)
    if (transit !== undefined) entry.transit = transit
    const tips = optString(raw, 'tips', n, errors)
    if (tips !== undefined) entry.tips = tips
    const memo = optString(raw, 'memo', n, errors)
    if (memo !== undefined) entry.memo = memo
    entries.push(entry)
  })
  return errors.length > 0 ? { ok: false, errors } : { ok: true, entries }
}

export type PlanKind = 'add' | 'update' | 'same'

export interface PlanRow {
  kind: PlanKind
  item: ScheduleItem
  /** update 일 때 고치기 전 일정 */
  before?: ScheduleItem
}

export interface ImportPlan {
  /** 붙여 넣은 순서대로 */
  rows: PlanRow[]
  /** DB 에 쓸 일정(내용이나 order 가 바뀐 것만) */
  writes: ScheduleItem[]
  adds: number
  updates: number
}

const FIELDS = ['startTime', 'endTime', 'place', 'lat', 'lng', 'transit', 'tips', 'memo'] as const

/** 가져온 칸으로 일정을 만든다. 가져온 글에 없는 칸은 지운다 — 고친 뒤 모습이 붙여 넣은 글과 같아야 미리보기와 맞는다 */
function build(entry: ImportEntry, base: Pick<ScheduleItem, 'id' | 'tripId' | 'order'>, existing?: ScheduleItem): ScheduleItem {
  const item: ScheduleItem = { ...(existing ?? {}), ...base, date: entry.date, title: entry.title }
  for (const key of FIELDS) {
    if (entry[key] === undefined) delete item[key]
    else (item as unknown as Record<string, unknown>)[key] = entry[key]
  }
  // 좌표를 바꿨으면 예전 구글 장소 ID 는 맞지 않는다
  if (existing?.placeId !== undefined && (existing.lat !== item.lat || existing.lng !== item.lng)) delete item.placeId
  return item
}

function sameContent(a: ScheduleItem, b: ScheduleItem): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  keys.delete('order')
  for (const k of keys) if ((a as unknown as Record<string, unknown>)[k] !== (b as unknown as Record<string, unknown>)[k]) return false
  return true
}

/**
 * existing 은 이 여행의 일정 전부. newId 는 새 일정 id 를 만든다.
 * 같은 일정을 두 줄이 가리키면 뒤 줄은 새 일정으로 더한다(한 일정을 두 번 고치지 않는다)
 */
export function planImport(existing: readonly ScheduleItem[], entries: readonly ImportEntry[], tripId: string, newId: () => string): ImportPlan {
  const mine = existing.filter((i) => i.tripId === tripId)
  const byId = new Map(mine.map((i) => [i.id, i] as const))
  const taken = new Set<string>()
  const rows: PlanRow[] = []
  for (const entry of entries) {
    let match = entry.id !== undefined ? byId.get(entry.id) : undefined
    if (match !== undefined && taken.has(match.id)) match = undefined
    match ??= mine.find((i) => !taken.has(i.id) && i.date === entry.date && i.title.trim() === entry.title)
    if (match === undefined) {
      rows.push({ kind: 'add', item: build(entry, { id: newId(), tripId, order: 0 }) })
      continue
    }
    taken.add(match.id)
    const item = build(entry, { id: match.id, tripId, order: match.order }, match)
    rows.push(sameContent(item, match) ? { kind: 'same', item } : { kind: 'update', item, before: match })
  }

  // 날마다 order 다시 매기기: 가져온 순서 → 그날 남은 원래 일정. 날짜를 옮긴 일정이 떠난 날도 다시 매긴다
  const touched = new Set<IsoDate>()
  for (const row of rows) {
    touched.add(row.item.date)
    if (row.before !== undefined) touched.add(row.before.date)
  }
  const result = new Map<string, ScheduleItem>(rows.map((r) => [r.item.id, r.item] as const))
  const writes: ScheduleItem[] = []
  for (const date of [...touched].sort()) {
    const imported = rows.filter((r) => r.item.date === date).map((r) => r.item)
    const rest = sortScheduleItems(mine.filter((i) => i.date === date && !result.has(i.id)))
    ;[...imported, ...rest].forEach((item, order) => {
      const original = byId.get(item.id)
      const next = item.order === order ? item : { ...item, order }
      result.set(next.id, next)
      if (original === undefined || !sameContent(next, original) || original.order !== order) writes.push(next)
    })
  }
  const finalRows = rows.map((r) => ({ ...r, item: result.get(r.item.id)! }))
  return {
    rows: finalRows,
    writes,
    adds: rows.filter((r) => r.kind === 'add').length,
    updates: rows.filter((r) => r.kind === 'update').length,
  }
}
