// 드라이브 백업·복원 — 기록은 JSON 한 파일, 영수증 사진은 장마다 파일 하나로 올리고 받는다 (F-19, D-42·D-43)
import { CHECKLIST_VERSION, DB_VERSION, ORDER_BY_DRAG_VERSION, SAVED_PLACES_VERSION, upgradeScheduleOrder, type TripCountDatabase } from '../db/index.ts'
import type { Category, ChecklistGroup, ChecklistItem, ExchangeRate, Expense, MerchantRule, Receipt, SavedPlace, ScheduleItem, Setting, Trip } from '../db/schema.ts'
import type { BackupDrive, DriveFile } from './drive.ts'
import { DEVICE_ID_KEY, getShareLink } from '../share/sync.ts'

export const BACKUP_FILE = 'tripcount-backup.json'
const IMAGE_PREFIX = 'receipt-'

/** 이 기기에만 해당하는 설정. 백업에 넣지 않고, 복원해도 이 기기 값을 지킨다 */
export const LAST_BACKUP_KEY = 'backup.lastAt'
export const DRIVE_LINKED_KEY = 'backup.driveLinked'
/** 공유 맞추기의 기기 id(DEVICE_ID_KEY)도 기기마다 달라야 해서 여기 든다 */
const LOCAL_KEYS = new Set([LAST_BACKUP_KEY, DRIVE_LINKED_KEY, DEVICE_ID_KEY])

/** 영수증 레코드에서 사진(Blob)을 떼고 사진 파일 이름을 단 것 */
export type ReceiptEntry = Omit<Receipt, 'image'> & { imageFile: string; imageType: string }

export interface BackupData {
  app: 'tripcount'
  format: 1
  /** 백업을 만든 앱의 DB 버전. 이 앱보다 새 버전의 백업은 받지 않는다 */
  dbVersion: number
  /** ISO 시각 */
  createdAt: string
  trips: Trip[]
  scheduleItems: ScheduleItem[]
  expenses: Expense[]
  receipts: ReceiptEntry[]
  categories: Category[]
  merchantRules: MerchantRule[]
  exchangeRates: ExchangeRate[]
  settings: Setting[]
  /** 준비물(F-18). DB v4 전 백업에는 없어 읽을 때 빈 목록으로 채운다 (D-85) */
  checklistItems: ChecklistItem[]
  checklistGroups: ChecklistGroup[]
  /** 가고 싶은 곳(D-133). DB v5 전 백업에는 없어 읽을 때 빈 목록으로 채운다 */
  savedPlaces: SavedPlace[]
}

export interface BackupCounts {
  trips: number
  expenses: number
  photos: number
}

export type BackupProgress =
  | { phase: 'read' }
  | { phase: 'photos'; done: number; total: number }
  | { phase: 'data' }
  | { phase: 'cleanup' }
  | { phase: 'download' }
  | { phase: 'save' }

export class NoBackupError extends Error {
  constructor() {
    super('드라이브에 백업이 없어요')
    this.name = 'NoBackupError'
  }
}

export class BackupFormatError extends Error {
  constructor(detail: string) {
    super(`백업 파일을 읽을 수 없어요. ${detail}`)
    this.name = 'BackupFormatError'
  }
}

const EXT: Readonly<Record<string, string>> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' }

/** 사진 파일 이름. 영수증 id 마다 하나이고, 사진을 바꾸면 영수증 id 가 새로 생기므로 같은 이름의 내용은 바뀌지 않는다 */
export function imageFileName(receipt: Pick<Receipt, 'id'>, type: string): string {
  return `${IMAGE_PREFIX}${receipt.id}.${EXT[type] ?? 'bin'}`
}

export function countsOf(data: Pick<BackupData, 'trips' | 'expenses' | 'receipts'>): BackupCounts {
  return { trips: data.trips.length, expenses: data.expenses.length, photos: data.receipts.length }
}

/** 기기의 기록 전부를 한 번에 읽는다. 사진은 Blob 그대로 receipts 에 남는다 */
async function readAll(db: TripCountDatabase): Promise<{ data: Omit<BackupData, 'receipts' | 'app' | 'format' | 'dbVersion' | 'createdAt'>; receipts: Receipt[] }> {
  const tx = db.transaction(['trips', 'scheduleItems', 'expenses', 'receipts', 'categories', 'merchantRules', 'exchangeRates', 'settings', 'checklistItems', 'checklistGroups', 'savedPlaces'], 'readonly')
  const [trips, scheduleItems, expenses, receipts, categories, merchantRules, exchangeRates, settings, checklistItems, checklistGroups, savedPlaces] = await Promise.all([
    tx.objectStore('trips').getAll(),
    tx.objectStore('scheduleItems').getAll(),
    tx.objectStore('expenses').getAll(),
    tx.objectStore('receipts').getAll(),
    tx.objectStore('categories').getAll(),
    tx.objectStore('merchantRules').getAll(),
    tx.objectStore('exchangeRates').getAll(),
    tx.objectStore('settings').getAll(),
    tx.objectStore('checklistItems').getAll(),
    tx.objectStore('checklistGroups').getAll(),
    tx.objectStore('savedPlaces').getAll(),
  ])
  await tx.done
  return {
    data: { trips, scheduleItems, expenses, categories, merchantRules, exchangeRates, settings: settings.filter((s) => !LOCAL_KEYS.has(s.key)), checklistItems, checklistGroups, savedPlaces },
    receipts,
  }
}

/**
 * 지금 백업. 순서가 중요하다 — 사진을 먼저 올리고 기록 JSON 을 마지막에 바꾼다.
 * 중간에 끊겨도 드라이브의 JSON 은 이미 다 올라간 사진만 가리킨다.
 * 사진은 드라이브에 같은 이름이 없을 때만 올린다(바뀌지 않으므로). JSON 이 더는 안 가리키는 사진은 마지막에 지운다
 */
export async function backupNow(
  db: TripCountDatabase,
  drive: BackupDrive,
  options: { now: string; onProgress?: (p: BackupProgress) => void },
): Promise<BackupCounts> {
  const progress = options.onProgress ?? (() => {})
  progress({ phase: 'read' })
  const { data, receipts } = await readAll(db)
  const files = await drive.listFiles()
  const byName = new Map(files.map((f) => [f.name, f]))

  const entries: ReceiptEntry[] = receipts.map(({ image, ...rest }) => {
    const imageType = image.type || 'image/jpeg'
    return { ...rest, imageFile: imageFileName(rest, imageType), imageType }
  })
  const missing = receipts.flatMap((r, i) => (byName.has(entries[i]!.imageFile) ? [] : [{ name: entries[i]!.imageFile, image: r.image }]))
  for (const [i, item] of missing.entries()) {
    progress({ phase: 'photos', done: i, total: missing.length })
    await drive.upload(item.name, item.image)
  }

  progress({ phase: 'data' })
  const backup: BackupData = { app: 'tripcount', format: 1, dbVersion: DB_VERSION, createdAt: options.now, ...data, receipts: entries }
  await drive.upload(BACKUP_FILE, new Blob([JSON.stringify(backup)], { type: 'application/json' }), byName.get(BACKUP_FILE)?.id)

  progress({ phase: 'cleanup' })
  const used = new Set(entries.map((e) => e.imageFile))
  for (const f of files) {
    if (!f.name.startsWith(IMAGE_PREFIX) || used.has(f.name)) continue
    // 남은 사진은 다음 백업에서 다시 지운다. 정리가 실패했다고 백업을 실패로 보지 않는다
    await drive.deleteFile(f.id).catch(() => {})
  }

  await db.put('settings', { key: LAST_BACKUP_KEY, value: options.now })
  return countsOf(backup)
}

function isArray(v: unknown): v is unknown[] {
  return Array.isArray(v)
}

/** 받은 JSON 이 이 앱의 백업인지 본다. 모양이 다르면 아무것도 바꾸지 않고 멈춘다 */
export function parseBackup(text: string): BackupData {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupFormatError('JSON 이 아니에요')
  }
  const b = raw as Partial<Record<keyof BackupData, unknown>>
  if (typeof raw !== 'object' || raw === null || b.app !== 'tripcount') throw new BackupFormatError('TripCount 백업이 아니에요')
  if (b.format !== 1) throw new BackupFormatError('모르는 백업 형식이에요. 앱을 새 버전으로 열어 주세요')
  if (typeof b.dbVersion !== 'number' || b.dbVersion > DB_VERSION) throw new BackupFormatError('더 새 버전의 앱에서 만든 백업이에요. 앱을 새 버전으로 열어 주세요')
  const lists = ['trips', 'scheduleItems', 'expenses', 'receipts', 'categories', 'merchantRules', 'exchangeRates', 'settings'] as const
  for (const key of lists) if (!isArray(b[key])) throw new BackupFormatError(`${key} 목록이 없어요`)
  if (typeof b.createdAt !== 'string') throw new BackupFormatError('만든 시각이 없어요')
  let data = raw as BackupData
  if (b.dbVersion < CHECKLIST_VERSION && b.checklistItems === undefined && b.checklistGroups === undefined) {
    data = { ...data, checklistItems: [], checklistGroups: [] }
  } else {
    if (!isArray(b.checklistItems)) throw new BackupFormatError('checklistItems 목록이 없어요')
    if (!isArray(b.checklistGroups)) throw new BackupFormatError('checklistGroups 목록이 없어요')
  }
  if (b.dbVersion < SAVED_PLACES_VERSION && b.savedPlaces === undefined) data = { ...data, savedPlaces: [] }
  else if (!isArray(b.savedPlaces)) throw new BackupFormatError('savedPlaces 목록이 없어요')
  return data
}

/** 드라이브에 있는 백업을 받아 읽는다. 복원 전 확인 창에 날짜·건수를 보여 줄 때도 쓴다 */
export async function fetchBackup(drive: BackupDrive): Promise<{ backup: BackupData; files: DriveFile[] }> {
  const files = await drive.listFiles()
  const file = files.find((f) => f.name === BACKUP_FILE)
  if (file === undefined) throw new NoBackupError()
  return { backup: parseBackup(await drive.downloadText(file.id)), files }
}

/**
 * 이 기기의 기록을 백업 내용으로 바꾼다. 사진을 전부 받은 다음에 한 트랜잭션으로 갈아 끼운다 —
 * 사진 하나라도 못 받으면 기기 기록은 그대로다. 이 기기 전용 설정(마지막 백업 시각·연결 표시)은 지킨다
 */
export async function restoreBackup(
  db: TripCountDatabase,
  drive: BackupDrive,
  fetched: { backup: BackupData; files: DriveFile[] },
  onProgress: (p: BackupProgress) => void = () => {},
): Promise<BackupCounts> {
  const { backup, files } = fetched
  const byName = new Map(files.map((f) => [f.name, f]))
  const receipts: Receipt[] = []
  for (const [i, entry] of backup.receipts.entries()) {
    onProgress({ phase: 'photos', done: i, total: backup.receipts.length })
    const file = byName.get(entry.imageFile)
    if (file === undefined) throw new BackupFormatError(`영수증 사진 ${entry.imageFile} 이 드라이브에 없어요`)
    const blob = await drive.downloadBlob(file.id)
    const { imageFile: _file, imageType, ...rest } = entry
    // 받은 Blob 의 type 은 서버 응답을 따른다. 백업에 남긴 원래 type 으로 다시 싼다
    receipts.push({ ...rest, image: new Blob([blob], { type: imageType }) })
  }

  onProgress({ phase: 'save' })
  // 순서 끌기(D-55) 전 백업은 일정 order 를 DB v3 마이그레이션과 같은 규칙으로 옮겨 넣는다
  let { scheduleItems, settings } = backup
  if (backup.dbVersion < ORDER_BY_DRAG_VERSION) {
    const up = upgradeScheduleOrder(scheduleItems, settings)
    const items = new Map(up.items.map((i) => [i.id, i] as const))
    const links = new Map(up.settings.map((s) => [s.key, s] as const))
    scheduleItems = scheduleItems.map((i) => items.get(i.id) ?? i)
    settings = settings.map((s) => links.get(s.key) ?? s)
  }
  const stores = ['trips', 'scheduleItems', 'expenses', 'receipts', 'categories', 'merchantRules', 'exchangeRates', 'settings', 'checklistItems', 'checklistGroups', 'savedPlaces'] as const
  const tx = db.transaction([...stores], 'readwrite')
  const keep = (await tx.objectStore('settings').getAll()).filter((s) => LOCAL_KEYS.has(s.key))
  await Promise.all(stores.map((s) => tx.objectStore(s).clear()))
  const puts: Promise<unknown>[] = []
  for (const v of backup.trips) puts.push(tx.objectStore('trips').put(v))
  for (const v of scheduleItems) puts.push(tx.objectStore('scheduleItems').put(v))
  for (const v of backup.expenses) puts.push(tx.objectStore('expenses').put(v))
  for (const v of receipts) puts.push(tx.objectStore('receipts').put(v))
  for (const v of backup.categories) puts.push(tx.objectStore('categories').put(v))
  for (const v of backup.merchantRules) puts.push(tx.objectStore('merchantRules').put(v))
  for (const v of backup.exchangeRates) puts.push(tx.objectStore('exchangeRates').put(v))
  for (const v of backup.checklistItems) puts.push(tx.objectStore('checklistItems').put(v))
  for (const v of backup.checklistGroups) puts.push(tx.objectStore('checklistGroups').put(v))
  for (const v of backup.savedPlaces) puts.push(tx.objectStore('savedPlaces').put(v))
  for (const v of [...settings.filter((s) => !LOCAL_KEYS.has(s.key)), ...keep]) puts.push(tx.objectStore('settings').put(v))
  await Promise.all([...puts, tx.done])
  return countsOf(backup)
}

/** 마지막 백업 시각(ISO). 백업한 적 없으면 null */
export async function lastBackupAt(db: TripCountDatabase): Promise<string | null> {
  const v = (await db.get('settings', LAST_BACKUP_KEY))?.value
  return typeof v === 'string' ? v : null
}

/** 이 기기에서 드라이브를 연결해 둔 적이 있나. 토큰은 메모리에만 있어 앱을 다시 열면 한 번 눌러 다시 잇는다 */
export async function wasDriveLinked(db: TripCountDatabase): Promise<boolean> {
  return (await db.get('settings', DRIVE_LINKED_KEY))?.value === true
}

export async function setDriveLinked(db: TripCountDatabase, linked: boolean): Promise<void> {
  if (linked) await db.put('settings', { key: DRIVE_LINKED_KEY, value: true })
  else await db.delete('settings', DRIVE_LINKED_KEY)
}

/** S1 에 백업 알림을 띄울 날 수. iOS 가 오래 안 쓴 웹앱 저장소를 지울 수 있어서다 (S10, D-46) */
export const BACKUP_REMIND_DAYS = 7

/**
 * 기록이 드라이브에 마지막으로 지켜진 시각(ISO). 백업 알림은 이 시각으로 셈한다 (D-81).
 * 여행마다 마지막 백업과 공유 맞추기 중 나중 것을 보고, 그중 가장 이른 것을 돌려준다.
 * 공유 맞추기는 그 여행의 기록만 공유 파일에 둔다(D-47). 영수증 사진은 맞춘 뒤 공유 사진 폴더에 올라가
 * 지출에 링크가 남는다(D-61) — 사진은 있는데 링크가 없는 지출이 있으면 그 여행의 맞추기는 셈하지 않는다.
 * 한 여행이라도 지켜진 적이 없으면 null
 */
export async function lastProtectedAt(db: TripCountDatabase): Promise<string | null> {
  const last = await lastBackupAt(db)
  const [trips, expenses] = await Promise.all([db.getAll('trips'), db.getAll('expenses')])
  const expenseById = new Map(expenses.map((e) => [e.id, e] as const))
  // 사진(Blob)을 읽지 않으려고 영수증은 지출 id 색인만 훑는다
  const photoWithoutLink = new Set<string>()
  let cursor = await db.transaction('receipts').store.index('by-expense').openKeyCursor()
  while (cursor !== null) {
    const expense = expenseById.get(cursor.key)
    if (expense !== undefined && expense.receiptPhoto === undefined) photoWithoutLink.add(expense.tripId)
    cursor = await cursor.continue()
  }
  let earliest: string | null = null
  for (const trip of trips) {
    const synced = photoWithoutLink.has(trip.id) ? undefined : (await getShareLink(db, trip.id))?.lastSyncedAt
    const at = laterOf(last, synced ?? null)
    if (at === null) return null
    if (earliest === null || Date.parse(at) < Date.parse(earliest)) earliest = at
  }
  return earliest ?? last
}

function laterOf(a: string | null, b: string | null): string | null {
  if (a === null) return b
  if (b === null) return a
  return Date.parse(b) > Date.parse(a) ? b : a
}

/** 백업을 권할지. 기록이 하나도 없으면 권하지 않는다 */
export function backupOverdue(last: string | null, hasData: boolean, now: Date): boolean {
  if (!hasData) return false
  if (last === null) return true
  return now.getTime() - new Date(last).getTime() > BACKUP_REMIND_DAYS * 24 * 60 * 60 * 1000
}
