// 공유 여행 맞추기 — 기기의 여행 기록과 드라이브 공유 파일을 merge.ts 규칙으로 합쳐 양쪽에 쓴다 (D-47·D-48)
import { DB_VERSION, ORDER_BY_DRAG_VERSION, tripRange, type TripCountDatabase } from '../db/index.ts'
import { legacyRenumber } from '../schedule/order.ts'
import type { Category, ChecklistGroup, ChecklistItem, Expense, SavedPlace, ScheduleItem, Trip } from '../db/schema.ts'
import {
  entryKey,
  fingerprint,
  localEntries,
  maxClock,
  mergeEntries,
  nextClock,
  sameEntries,
  toBase,
  type BaseEntries,
  type Entries,
  type LocalRecord,
  type RecordKind,
} from './merge.ts'

/** 이 기기 id. 기기마다 달라야 하므로 백업에 넣지 않는다(backup.ts LOCAL_KEYS) */
export const DEVICE_ID_KEY = 'device.id'
/** 공유 여행 하나의 연결 정보는 settings 의 `share.trip.<tripId>` 에 둔다 */
export const SHARE_KEY_PREFIX = 'share.trip.'

export function shareKey(tripId: string): string {
  return `${SHARE_KEY_PREFIX}${tripId}`
}

export interface ShareLink {
  tripId: string
  /** 드라이브 공유 파일 id */
  fileId: string
  /** 마지막으로 맞춘 상태 — 이번에 이 기기에서 무엇이 바뀌었는지 가리는 기준 */
  base: BaseEntries
  /** ISO 시각 */
  lastSyncedAt?: string
}

export interface SharedTripFile {
  app: 'tripcount'
  format: 'shared-trip'
  version: 1
  /** 파일을 마지막으로 쓴 앱의 DB 버전. 이 앱보다 새면 맞추지 않는다 */
  dbVersion: number
  tripId: string
  /** 드라이브에서 알아보기 쉽게 남기는 여행 이름 */
  tripName: string
  /** ISO 시각 */
  updatedAt: string
  entries: Entries
}

/** 공유 파일 하나를 읽고 쓰는 드라이브 기능. 테스트는 메모리 구현으로 대신한다 */
export interface ShareDrive {
  /** 내용과 그때의 버전. 버전은 파일이 바뀔 때마다 올라간다 */
  read(fileId: string): Promise<{ text: string; version: string }>
  version(fileId: string): Promise<string>
  write(fileId: string, text: string): Promise<void>
  /** 공유 폴더에 새 파일을 만들고 id 를 돌려준다 */
  create(name: string, text: string): Promise<string>
}

export interface SyncOptions {
  /** 지금 시각(ms) */
  now: () => number
  newId?: () => string
}

export interface SyncResult {
  /** 이 기기에 들어오거나 바뀌거나 지워진 기록 수. 0 이 아니면 화면을 다시 읽는다 */
  applied: number
  /** 드라이브 파일을 새로 썼나 */
  wrote: boolean
}

export class ShareFormatError extends Error {
  constructor(detail: string) {
    super(`공유 파일을 읽을 수 없어요. ${detail}`)
    this.name = 'ShareFormatError'
  }
}

export class ShareConflictError extends Error {
  constructor() {
    super('동행자가 동시에 고치고 있어요. 잠시 뒤 다시 맞춰 주세요')
    this.name = 'ShareConflictError'
  }
}

export function sharedFileName(tripName: string): string {
  return `TripCount 공유 - ${tripName}.json`
}

const KINDS: ReadonlySet<string> = new Set(['trip', 'schedule', 'expense', 'category', 'checklist', 'checklistGroup', 'place'])

export function parseSharedFile(text: string): SharedTripFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new ShareFormatError('JSON 이 아니에요')
  }
  const f = raw as Partial<SharedTripFile>
  if (f.app !== 'tripcount' || f.format !== 'shared-trip') throw new ShareFormatError('TripCount 공유 파일이 아니에요')
  if (f.version !== 1) throw new ShareFormatError('앱을 새로고침해 새 버전으로 올려 주세요')
  if (typeof f.dbVersion !== 'number' || f.dbVersion > DB_VERSION) throw new ShareFormatError('앱을 새로고침해 새 버전으로 올려 주세요')
  if (typeof f.tripId !== 'string' || f.tripId === '' || typeof f.entries !== 'object' || f.entries === null) throw new ShareFormatError('내용이 비었어요')
  for (const [key, e] of Object.entries(f.entries)) {
    const ok =
      typeof e === 'object' &&
      e !== null &&
      KINDS.has(e.kind) &&
      typeof e.id === 'string' &&
      key === entryKey(e.kind, e.id) &&
      typeof e.t === 'number' &&
      typeof e.d === 'string' &&
      (e.deleted === true || (typeof e.data === 'object' && e.data !== null))
    if (!ok) throw new ShareFormatError(`'${key}' 항목이 이상해요`)
  }
  const file = f as SharedTripFile
  if (file.dbVersion < ORDER_BY_DRAG_VERSION) upgradeScheduleOrder(file.entries)
  return file
}

/**
 * 순서 끌기(D-55) 전 앱이 쓴 파일의 일정 order 를 DB v3 마이그레이션과 같은 규칙으로 옮긴다.
 * 마이그레이션한 기기의 기록과 내용이 같아져, 아무도 안 고친 일정이 고친 것처럼 보이지 않는다. 꼬리표(t, d)는 그대로 둔다
 */
function upgradeScheduleOrder(entries: Entries): void {
  const items = Object.values(entries).flatMap((e) => (e.kind === 'schedule' && e.deleted !== true ? [e.data as ScheduleItem] : []))
  for (const item of legacyRenumber(items)) entries[entryKey('schedule', item.id)]!.data = item
}

function serialize(tripId: string, tripName: string, entries: Entries, now: number): string {
  const file: SharedTripFile = {
    app: 'tripcount',
    format: 'shared-trip',
    version: 1,
    dbVersion: DB_VERSION,
    tripId,
    tripName,
    updatedAt: new Date(now).toISOString(),
    entries,
  }
  return JSON.stringify(file)
}

export async function getDeviceId(db: TripCountDatabase, newId: () => string = () => crypto.randomUUID()): Promise<string> {
  const found = await db.get('settings', DEVICE_ID_KEY)
  if (typeof found?.value === 'string') return found.value
  const id = newId()
  await db.put('settings', { key: DEVICE_ID_KEY, value: id })
  return id
}

export async function getShareLink(db: TripCountDatabase, tripId: string): Promise<ShareLink | undefined> {
  const found = await db.get('settings', shareKey(tripId))
  return (found?.value as ShareLink | undefined) ?? undefined
}

/** 이 기기에서만 공유를 끊는다. 드라이브 파일과 동행자 기기의 기록은 그대로다 */
export async function stopSharing(db: TripCountDatabase, tripId: string): Promise<void> {
  await db.delete('settings', shareKey(tripId))
}

/**
 * 공유할 기록 — 여행, 일정, 지출, 준비물과 그 그룹(D-85), 가고 싶은 곳(D-133), 그리고 그 지출이 쓰는 사용자 분류.
 * 영수증 사진은 넣지 않는다(D-48). 기본 분류는 모든 기기에 같은 id 로 있으니 넣지 않는다.
 * '나만' 준비물(D-107)은 넣지 않고 그 키를 mineKeys 로 따로 돌려준다
 */
export async function readTripRecords(
  db: TripCountDatabase,
  tripId: string,
): Promise<{ trip: Trip | undefined; records: LocalRecord[]; mineKeys: Set<string> }> {
  const tx = db.transaction(['trips', 'scheduleItems', 'expenses', 'categories', 'checklistItems', 'checklistGroups', 'savedPlaces'], 'readonly')
  const range = tripRange(tripId)
  const [trip, schedule, expenses, categories, checklist, checklistGroups, places] = await Promise.all([
    tx.objectStore('trips').get(tripId),
    tx.objectStore('scheduleItems').index('by-trip-date').getAll(range),
    tx.objectStore('expenses').index('by-trip-spentAt').getAll(range),
    tx.objectStore('categories').getAll(),
    tx.objectStore('checklistItems').index('by-trip').getAll(tripId),
    tx.objectStore('checklistGroups').index('by-trip').getAll(tripId),
    tx.objectStore('savedPlaces').index('by-trip').getAll(tripId),
  ])
  await tx.done
  if (trip === undefined) return { trip, records: [], mineKeys: new Set() }
  const used = new Set(expenses.map((e) => e.categoryId))
  const mineKeys = new Set(checklist.filter((c) => c.mine === true).map((c) => entryKey('checklist', c.id)))
  const records: LocalRecord[] = [
    { kind: 'trip', id: trip.id, data: trip },
    ...schedule.map((s): LocalRecord => ({ kind: 'schedule', id: s.id, data: s })),
    ...expenses.map((e): LocalRecord => ({ kind: 'expense', id: e.id, data: e })),
    ...checklist.filter((c) => c.mine !== true).map((c): LocalRecord => ({ kind: 'checklist', id: c.id, data: c })),
    ...checklistGroups.map((g): LocalRecord => ({ kind: 'checklistGroup', id: g.id, data: g })),
    ...places.map((p): LocalRecord => ({ kind: 'place', id: p.id, data: p })),
    ...categories.filter((c) => !c.isDefault && used.has(c.id)).map((c): LocalRecord => ({ kind: 'category', id: c.id, data: c })),
  ]
  return { trip, records, mineKeys }
}

/**
 * '나만' 항목의 키를 기준에서 뺀다. 함께였다가 나만이 된 항목이 이 기기에서 '사라진 것'으로 보여
 * 지운 표시가 올라가면 동행자 폰에서도 지워지기 때문이다. 기준에 없으니 지운 표시도, 새 꼬리표도 생기지 않는다
 */
function withoutMine(base: BaseEntries, mineKeys: ReadonlySet<string>): BaseEntries {
  if (mineKeys.size === 0) return base
  const out: BaseEntries = {}
  for (const [key, entry] of Object.entries(base)) if (!mineKeys.has(key)) out[key] = entry
  return out
}

/** 공유 파일에서 온 내용이 이 여행의 것인지. 다른 여행이나 기본 분류를 덮어쓰지 못하게 막는다 */
function belongsToTrip(kind: RecordKind, id: string, data: unknown, tripId: string): boolean {
  const d = data as { id?: unknown; tripId?: unknown; isDefault?: unknown }
  if (d.id !== id) return false
  switch (kind) {
    case 'trip':
      return id === tripId
    case 'schedule':
    case 'expense':
    case 'checklist':
    case 'checklistGroup':
    case 'place':
      return d.tripId === tripId
    case 'category':
      return d.isDefault === false
  }
}

/**
 * 합친 결과를 기기에 쓴다. 한 트랜잭션이다.
 * 맞추는 동안 사용자가 고친 기록(snapshot 과 지문이 다름)은 건너뛰고 기준도 옛것으로 둔다 — 다음 맞추기에서 그 변경이 올라간다
 */
async function applyEntries(
  db: TripCountDatabase,
  tripId: string,
  merged: Entries,
  snapshot: ReadonlyMap<string, string>,
  link: ShareLink,
  syncedAt: string,
): Promise<number> {
  const tx = db.transaction(['trips', 'scheduleItems', 'expenses', 'receipts', 'categories', 'checklistItems', 'checklistGroups', 'savedPlaces', 'settings'], 'readwrite')
  const stores = {
    trip: tx.objectStore('trips'),
    schedule: tx.objectStore('scheduleItems'),
    expense: tx.objectStore('expenses'),
    category: tx.objectStore('categories'),
    checklist: tx.objectStore('checklistItems'),
    checklistGroup: tx.objectStore('checklistGroups'),
    place: tx.objectStore('savedPlaces'),
  }
  const base = toBase(merged)
  const removedSchedule = new Set<string>()
  let applied = 0
  for (const [key, entry] of Object.entries(merged)) {
    const store = stores[entry.kind]
    const current: unknown = await store.get(entry.id)
    // 이 기기의 '나만' 항목은 공유 쪽 내용(동행자가 고치거나 지운 것)으로 덮지 않고 기준에서도 뺀다.
    // 나중에 '함께'로 돌리면 기준에 없어 새 꼬리표가 붙고, 그사이 동행자가 지웠어도 다시 올라간다 (D-107)
    if (entry.kind === 'checklist' && (current as ChecklistItem | undefined)?.mine === true) {
      delete base[key]
      continue
    }
    const currentH = current === undefined ? undefined : fingerprint(current)
    if (currentH !== snapshot.get(key)) {
      // 맞추는 사이에 이 기기에서 바뀌었다
      if (link.base[key] === undefined) delete base[key]
      else base[key] = link.base[key]
      continue
    }
    if (entry.deleted === true) {
      if (current === undefined || entry.kind === 'category' || entry.kind === 'trip') continue
      if (entry.kind === 'expense') {
        const receipts = tx.objectStore('receipts')
        for (const id of await receipts.index('by-expense').getAllKeys(entry.id)) await receipts.delete(id)
        await stores.expense.delete(entry.id)
      } else if (entry.kind === 'checklist') {
        await stores.checklist.delete(entry.id)
      } else if (entry.kind === 'checklistGroup') {
        await stores.checklistGroup.delete(entry.id)
      } else if (entry.kind === 'place') {
        await stores.place.delete(entry.id)
      } else {
        await stores.schedule.delete(entry.id)
        removedSchedule.add(entry.id)
      }
      applied++
      continue
    }
    if (!belongsToTrip(entry.kind, entry.id, entry.data, tripId)) {
      delete base[key]
      continue
    }
    if (currentH === fingerprint(entry.data)) continue
    switch (entry.kind) {
      case 'trip':
        await stores.trip.put(entry.data as Trip)
        break
      case 'schedule':
        await stores.schedule.put(entry.data as ScheduleItem)
        break
      case 'expense':
        await stores.expense.put(entry.data as Expense)
        break
      case 'category':
        await stores.category.put(entry.data as Category)
        break
      case 'checklist':
        await stores.checklist.put(entry.data as ChecklistItem)
        break
      case 'checklistGroup':
        await stores.checklistGroup.put(entry.data as ChecklistGroup)
        break
      case 'place':
        await stores.place.put(entry.data as SavedPlace)
        break
    }
    applied++
  }
  // 지워진 일정에 붙어 있던 이 기기 지출은 미배정으로 돌린다(F-04). 기준은 그대로라 다음 맞추기에서 이 변경이 올라간다
  if (removedSchedule.size > 0) {
    for (const expense of await stores.expense.index('by-trip-spentAt').getAll(tripRange(tripId))) {
      if (expense.scheduleItemId === undefined || !removedSchedule.has(expense.scheduleItemId)) continue
      const { scheduleItemId: _drop, ...rest } = expense
      await stores.expense.put(rest)
    }
  }
  const next: ShareLink = { ...link, base, lastSyncedAt: syncedAt }
  await tx.objectStore('settings').put({ key: shareKey(tripId), value: next })
  await tx.done
  return applied
}

function snapshotOf(records: readonly LocalRecord[]): Map<string, string> {
  return new Map(records.map((r) => [entryKey(r.kind, r.id), fingerprint(r.data)]))
}

/** 여행을 처음 공유한다. 드라이브 공유 폴더에 파일을 만들고 이 기기에 연결을 남긴다 */
export async function startSharing(db: TripCountDatabase, drive: ShareDrive, tripId: string, options: SyncOptions): Promise<ShareLink> {
  const existing = await getShareLink(db, tripId)
  if (existing !== undefined) return existing
  const deviceId = await getDeviceId(db, options.newId)
  const { trip, records } = await readTripRecords(db, tripId)
  if (trip === undefined) throw new Error('여행을 찾지 못했어요')
  const now = options.now()
  const entries = localEntries(records, {}, now, deviceId)
  const fileId = await drive.create(sharedFileName(trip.name), serialize(tripId, trip.name, entries, now))
  const link: ShareLink = { tripId, fileId, base: toBase(entries), lastSyncedAt: new Date(now).toISOString() }
  await db.put('settings', { key: shareKey(tripId), value: link })
  return link
}

/**
 * 맞추기 한 번. 파일을 읽고, 이 기기 기록과 합치고, 그사이 파일이 안 바뀌었으면 쓰고, 기기에 반영한다.
 * 파일이 그사이 바뀌었으면 처음부터 다시(세 번까지). 그래도 겹치는 쓰기는 merge.ts 주석대로 다음 맞추기에서 메워진다
 */
export async function syncSharedTrip(db: TripCountDatabase, drive: ShareDrive, tripId: string, options: SyncOptions): Promise<SyncResult> {
  const link = await getShareLink(db, tripId)
  if (link === undefined) throw new Error('공유 중인 여행이 아니에요')
  return syncWithLink(db, drive, link, options)
}

async function syncWithLink(db: TripCountDatabase, drive: ShareDrive, link: ShareLink, options: SyncOptions): Promise<SyncResult> {
  const deviceId = await getDeviceId(db, options.newId)
  for (let attempt = 0; attempt < 3; attempt++) {
    const { text, version } = await drive.read(link.fileId)
    const remote = parseSharedFile(text)
    if (remote.tripId !== link.tripId) throw new ShareFormatError('다른 여행의 파일이에요')
    const { trip, records, mineKeys } = await readTripRecords(db, link.tripId)
    if (trip === undefined) throw new Error('이 기기에서 여행을 찾지 못했어요')
    const clock = nextClock(options.now(), maxClock(link.base, remote.entries))
    const local = localEntries(records, withoutMine(link.base, mineKeys), clock, deviceId)
    const merged = mergeEntries(local, remote.entries)
    let wrote = false
    if (!sameEntries(merged, remote.entries)) {
      if ((await drive.version(link.fileId)) !== version) continue
      const mergedTrip = merged[entryKey('trip', link.tripId)]?.data as Trip | undefined
      await drive.write(link.fileId, serialize(link.tripId, mergedTrip?.name ?? trip.name, merged, options.now()))
      wrote = true
    }
    const applied = await applyEntries(db, link.tripId, merged, snapshotOf(records), link, new Date(options.now()).toISOString())
    return { applied, wrote }
  }
  throw new ShareConflictError()
}

/**
 * 동행자가 공유받은 파일로 여행을 연다. 이미 이 기기에 같은 여행이 있으면
 * 내용이 같은 기록은 파일 쪽 꼬리표를 받아 덮어쓰지 않게 하고, 다른 기록만 이 기기 것으로 올린다
 */
export async function joinSharedTrip(db: TripCountDatabase, drive: ShareDrive, fileId: string, options: SyncOptions): Promise<string> {
  const { text } = await drive.read(fileId)
  const remote = parseSharedFile(text)
  const existing = await getShareLink(db, remote.tripId)
  if (existing !== undefined && existing.fileId === fileId) {
    await syncWithLink(db, drive, existing, options)
    return remote.tripId
  }
  const { records } = await readTripRecords(db, remote.tripId)
  const base: BaseEntries = {}
  for (const r of records) {
    const key = entryKey(r.kind, r.id)
    const e = remote.entries[key]
    if (e !== undefined && e.deleted !== true) base[key] = { t: e.t, d: e.d, h: fingerprint(e.data) }
  }
  const link: ShareLink = { tripId: remote.tripId, fileId, base }
  if (records.length === 0) {
    // 처음 받는 여행 — 파일 내용을 그대로 넣는다. 아직 이 기기에 여행이 없어 syncWithLink 의 '여행 없음' 검사를 거치지 않는다
    const merged = remote.entries
    await applyEntries(db, remote.tripId, merged, new Map(), link, new Date(options.now()).toISOString())
    if ((await db.get('trips', remote.tripId)) === undefined) {
      await stopSharing(db, remote.tripId)
      throw new ShareFormatError('여행 정보가 없어요')
    }
    return remote.tripId
  }
  await syncWithLink(db, drive, link, options)
  return remote.tripId
}
