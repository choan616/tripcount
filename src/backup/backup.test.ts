// 백업·복원 테스트 — 메모리 드라이브에 올렸다가 빈 기기로 받으면 기록과 영수증 사진 바이트가 그대로인지 본다
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeTripCountDB, DB_NAME, DB_VERSION, openTripCountDB, type TripCountDatabase } from '../db/index.ts'
import type { Expense, Receipt, Trip } from '../db/schema.ts'
import {
  BACKUP_FILE,
  backupNow,
  backupOverdue,
  BackupFormatError,
  fetchBackup,
  lastBackupAt,
  LAST_BACKUP_KEY,
  lastProtectedAt,
  NoBackupError,
  parseBackup,
  restoreBackup,
  setDriveLinked,
  wasDriveLinked,
} from './backup.ts'
import type { BackupDrive, DriveFile } from './drive.ts'
import { normalizeClientId, projectNumberOf } from './drive.ts'
import { shareKey } from '../share/sync.ts'

/** 드라이브 폴더 하나를 흉내 낸다. 올리기·지우기 횟수를 센다 */
class MemoryDrive implements BackupDrive {
  files = new Map<string, { name: string; blob: Blob; modifiedTime: string }>()
  uploads: string[] = []
  deletes: string[] = []
  failUploadAt: string | null = null
  private seq = 0
  async listFiles(): Promise<DriveFile[]> {
    return [...this.files].map(([id, f]) => ({ id, name: f.name, modifiedTime: f.modifiedTime }))
  }
  async downloadText(id: string): Promise<string> {
    return this.get(id).text()
  }
  async downloadBlob(id: string): Promise<Blob> {
    // 실제 드라이브처럼 type 은 믿을 수 없다고 보고 비워 준다
    return new Blob([await this.get(id).arrayBuffer()])
  }
  async upload(name: string, blob: Blob, existingId?: string): Promise<void> {
    if (name === this.failUploadAt) throw new Error('끊김')
    this.uploads.push(name)
    this.files.set(existingId ?? `f${++this.seq}`, { name, blob, modifiedTime: '2026-12-12T00:00:00Z' })
  }
  async deleteFile(id: string): Promise<void> {
    this.deletes.push(this.files.get(id)?.name ?? id)
    this.files.delete(id)
  }
  private get(id: string): Blob {
    const f = this.files.get(id)
    if (f === undefined) throw new Error('404')
    return f.blob
  }
  named(name: string): Blob | undefined {
    return [...this.files.values()].find((f) => f.name === name)?.blob
  }
}

let db: TripCountDatabase
beforeEach(async () => {
  db = await openTripCountDB()
})
afterEach(async () => {
  await wipe()
})

async function wipe(): Promise<void> {
  await closeTripCountDB()
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
  })
}

/** 다른 폰 — 기기 DB 를 지우고 새로 연다 */
async function newPhone(): Promise<TripCountDatabase> {
  await wipe()
  return openTripCountDB()
}

const trip: Trip = {
  id: 't1',
  name: '오사카',
  startDate: '2026-03-10',
  endDate: '2026-03-14',
  countries: ['JP'],
  baseCurrency: 'JPY',
  homeCurrency: 'KRW',
  travelers: [
    { id: 'a', name: '나' },
    { id: 'b', name: '친구' },
  ],
  createdAt: '2026-03-01T10:00',
}

function expense(id: string): Expense {
  return {
    id,
    tripId: 't1',
    amount: 1200,
    currency: 'JPY',
    rateToHome: 9.1,
    amountHome: 10920,
    paidBy: 'a',
    splitAmong: ['a', 'b'],
    categoryId: 'food',
    paymentMethod: 'cash',
    phase: 'trip',
    spentAt: '2026-03-11T12:30',
    source: 'ocr',
    createdAt: '2026-03-11T12:31',
  }
}

function receipt(id: string, expenseId: string, bytes: number[]): Receipt {
  return {
    id,
    expenseId,
    image: new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }),
    ocrText: '合計 1200',
    ocrConfidence: 71,
    parsedFields: { total: 1200 },
    createdAt: '2026-03-11T12:31',
  }
}

async function seed(): Promise<void> {
  await db.put('trips', trip)
  await db.put('scheduleItems', { id: 's1', tripId: 't1', date: '2026-03-11', title: '도톤보리', order: 0 })
  await db.put('expenses', expense('e1'))
  await db.put('expenses', expense('e2'))
  await db.put('receipts', receipt('r1', 'e1', [0xff, 0xd8, 1, 2, 3]))
  await db.put('receipts', receipt('r2', 'e2', [0xff, 0xd8, 9, 8]))
  await db.put('exchangeRates', { date: '2026-03-11', base: 'JPY', quote: 'KRW', rate: 9.1, source: 'api' })
  await db.put('merchantRules', { pattern: 'LAWSON', categoryId: 'food', hitCount: 2, updatedAt: '2026-03-11T12:31' })
  await db.put('categories', { id: 'gift', name: '선물', icon: 'gift', color: '#123456', isDefault: false, order: 9 })
  await db.put('settings', { key: 'rateProvider', value: 'manual' })
  await db.put('checklistGroups', { id: 'g1', tripId: 't1', name: '서류', order: 0, createdAt: '2026-03-01T10:00' })
  await db.put('checklistItems', { id: 'c1', tripId: 't1', text: '여권', done: true, groupId: 'g1', order: 0, createdAt: '2026-03-01T10:00' })
  await db.put('savedPlaces', { id: 'p1', tripId: 't1', title: '포트타워', place: '神戸ポートタワー', lat: 34.6826, lng: 135.1867, order: 0, createdAt: '2026-03-01T10:00' })
}

async function bytesOf(blob: Blob): Promise<number[]> {
  return [...new Uint8Array(await blob.arrayBuffer())]
}

describe('백업 후 다른 폰에서 복원', () => {
  it('여행·일정·지출·분류·환율·설정과 영수증 사진 바이트가 그대로 돌아온다', async () => {
    await seed()
    const drive = new MemoryDrive()
    const counts = await backupNow(db, drive, { now: '2026-12-12T08:00:00.000Z' })
    expect(counts).toEqual({ trips: 1, expenses: 2, photos: 2 })
    const before = {
      trips: await db.getAll('trips'),
      schedule: await db.getAll('scheduleItems'),
      expenses: await db.getAll('expenses'),
      categories: await db.getAll('categories'),
      rules: await db.getAll('merchantRules'),
      rates: await db.getAll('exchangeRates'),
      checklist: await db.getAll('checklistItems'),
      checklistGroups: await db.getAll('checklistGroups'),
      places: await db.getAll('savedPlaces'),
    }

    const phone = await newPhone()
    const fetched = await fetchBackup(drive)
    expect(fetched.backup.createdAt).toBe('2026-12-12T08:00:00.000Z')
    await restoreBackup(phone, drive, fetched)

    expect(await phone.getAll('trips')).toEqual(before.trips)
    expect(await phone.getAll('scheduleItems')).toEqual(before.schedule)
    expect(await phone.getAll('expenses')).toEqual(before.expenses)
    expect(await phone.getAll('categories')).toEqual(before.categories)
    expect(await phone.getAll('merchantRules')).toEqual(before.rules)
    expect(await phone.getAll('exchangeRates')).toEqual(before.rates)
    expect(await phone.getAll('checklistItems')).toEqual(before.checklist)
    expect(await phone.getAll('checklistGroups')).toEqual(before.checklistGroups)
    expect(before.checklist).toHaveLength(1)
    expect(before.checklistGroups).toHaveLength(1)
    expect(await phone.getAll('savedPlaces')).toEqual(before.places)
    expect(before.places).toHaveLength(1)
    expect((await phone.get('settings', 'rateProvider'))?.value).toBe('manual')

    const r1 = await phone.get('receipts', 'r1')
    expect(r1).toMatchObject({ expenseId: 'e1', ocrText: '合計 1200', ocrConfidence: 71, parsedFields: { total: 1200 } })
    expect(r1!.image.type).toBe('image/jpeg')
    expect(await bytesOf(r1!.image)).toEqual([0xff, 0xd8, 1, 2, 3])
    expect(await bytesOf((await phone.get('receipts', 'r2'))!.image)).toEqual([0xff, 0xd8, 9, 8])
    // 인덱스도 다시 선다 — 지출에서 영수증을 찾을 수 있어야 화면에 사진이 뜬다
    expect(await phone.getAllFromIndex('receipts', 'by-expense', 'e2')).toHaveLength(1)
  })

  it('드라이브에는 기록 JSON 하나와 사진 파일이 장마다 하나씩 생긴다', async () => {
    await seed()
    const drive = new MemoryDrive()
    await backupNow(db, drive, { now: '2026-12-12T08:00:00.000Z' })
    // 사진이 먼저, 기록 JSON 이 마지막
    expect(drive.uploads).toEqual(['receipt-r1.jpg', 'receipt-r2.jpg', BACKUP_FILE])
    const json = JSON.parse(await drive.named(BACKUP_FILE)!.text())
    expect(json).toMatchObject({ app: 'tripcount', format: 1, dbVersion: DB_VERSION })
    // JSON 안에는 사진 바이트가 없고 파일 이름만 있다
    expect(json.receipts[0]).not.toHaveProperty('image')
    expect(json.receipts.map((r: { imageFile: string }) => r.imageFile).sort()).toEqual(['receipt-r1.jpg', 'receipt-r2.jpg'])
  })
})

describe('두 번째 백업', () => {
  it('이미 올린 사진은 다시 올리지 않고, 새 사진만 올리고, 지운 영수증의 사진은 드라이브에서도 지운다', async () => {
    await seed()
    const drive = new MemoryDrive()
    await backupNow(db, drive, { now: '2026-12-12T08:00:00.000Z' })
    drive.uploads = []

    await db.delete('receipts', 'r1')
    await db.put('receipts', receipt('r3', 'e1', [7]))
    await backupNow(db, drive, { now: '2026-12-13T08:00:00.000Z' })

    expect(drive.uploads).toEqual(['receipt-r3.jpg', BACKUP_FILE])
    expect(drive.deletes).toEqual(['receipt-r1.jpg'])
    // 기록 JSON 은 새로 만들지 않고 같은 파일을 바꾼다
    expect([...drive.files.values()].filter((f) => f.name === BACKUP_FILE)).toHaveLength(1)
    expect(await lastBackupAt(db)).toBe('2026-12-13T08:00:00.000Z')
  })

  it('사진을 올리다 끊기면 드라이브의 기록 JSON 은 앞 백업 그대로다', async () => {
    await seed()
    const drive = new MemoryDrive()
    await backupNow(db, drive, { now: '2026-12-12T08:00:00.000Z' })
    await db.put('receipts', receipt('r3', 'e1', [7]))
    await db.put('expenses', expense('e3'))
    drive.failUploadAt = 'receipt-r3.jpg'
    await expect(backupNow(db, drive, { now: '2026-12-13T08:00:00.000Z' })).rejects.toThrow('끊김')
    const { backup } = await fetchBackup(drive)
    expect(backup.createdAt).toBe('2026-12-12T08:00:00.000Z')
    expect(backup.expenses).toHaveLength(2)
    expect(await lastBackupAt(db)).toBe('2026-12-12T08:00:00.000Z')
  })
})

describe('복원', () => {
  it('이 기기에만 있던 기록은 백업 내용으로 바뀌고, 이 기기의 연결 표시·마지막 백업 시각은 남는다', async () => {
    await seed()
    const drive = new MemoryDrive()
    await backupNow(db, drive, { now: '2026-12-12T08:00:00.000Z' })

    const phone = await newPhone()
    await phone.put('trips', { ...trip, id: 'other', name: '이 폰에만 있던 여행' })
    await setDriveLinked(phone, true)
    await phone.put('settings', { key: LAST_BACKUP_KEY, value: '2026-12-01T00:00:00.000Z' })
    await restoreBackup(phone, drive, await fetchBackup(drive))

    expect((await phone.getAll('trips')).map((t) => t.id)).toEqual(['t1'])
    expect(await wasDriveLinked(phone)).toBe(true)
    expect(await lastBackupAt(phone)).toBe('2026-12-01T00:00:00.000Z')
  })

  it('사진 파일이 드라이브에 없으면 멈추고 기기 기록은 그대로 둔다', async () => {
    await seed()
    const drive = new MemoryDrive()
    await backupNow(db, drive, { now: '2026-12-12T08:00:00.000Z' })
    const id = [...drive.files].find(([, f]) => f.name === 'receipt-r2.jpg')![0]
    drive.files.delete(id)

    const phone = await newPhone()
    await phone.put('trips', { ...trip, id: 'mine' })
    await expect(restoreBackup(phone, drive, await fetchBackup(drive))).rejects.toThrow(BackupFormatError)
    expect((await phone.getAll('trips')).map((t) => t.id)).toEqual(['mine'])
  })

  it('순서 끌기 전(DB v2) 백업은 일정 순서를 보던 그대로 옮겨 넣는다 (D-55)', async () => {
    const phone = await newPhone()
    const scheduleItems = [
      { id: 'late', tripId: 't1', date: '2026-03-11', title: '저녁', startTime: '18:00', order: 0 },
      { id: 'early', tripId: 't1', date: '2026-03-11', title: '아침', startTime: '08:00', order: 1 },
    ]
    const backup = parseBackup(
      JSON.stringify({ app: 'tripcount', format: 1, dbVersion: 2, createdAt: 'x', trips: [trip], scheduleItems, expenses: [], receipts: [], categories: [], merchantRules: [], exchangeRates: [], settings: [] }),
    )
    await restoreBackup(phone, new MemoryDrive(), { backup, files: [] })
    expect(Object.fromEntries((await phone.getAll('scheduleItems')).map((i) => [i.id, i.order]))).toEqual({ early: 0, late: 1 })
  })

  it('드라이브에 백업이 없으면 알려 준다', async () => {
    await expect(fetchBackup(new MemoryDrive())).rejects.toThrow(NoBackupError)
  })
})

describe('parseBackup', () => {
  const ok = { app: 'tripcount', format: 1, dbVersion: DB_VERSION, createdAt: 'x', trips: [], scheduleItems: [], expenses: [], receipts: [], categories: [], merchantRules: [], exchangeRates: [], settings: [], checklistItems: [], checklistGroups: [], savedPlaces: [] }
  it('이 앱의 백업이 아니면 거절한다', () => {
    expect(() => parseBackup('nope')).toThrow(BackupFormatError)
    expect(() => parseBackup(JSON.stringify({ ...ok, app: 'yomenai' }))).toThrow('TripCount 백업이 아니에요')
    expect(() => parseBackup(JSON.stringify({ ...ok, expenses: undefined }))).toThrow('expenses')
  })
  it('더 새 버전 앱의 백업은 받지 않는다', () => {
    expect(() => parseBackup(JSON.stringify({ ...ok, dbVersion: DB_VERSION + 1 }))).toThrow('새 버전')
  })
  it('준비물 전(DB v3) 백업은 준비물을 빈 목록으로 읽고, 그 뒤 백업에 목록이 없으면 거절한다 (D-85)', () => {
    const { checklistItems: _drop, checklistGroups: _dropGroups, ...old } = ok
    const parsed = parseBackup(JSON.stringify({ ...old, dbVersion: 3 }))
    expect([parsed.checklistItems, parsed.checklistGroups]).toEqual([[], []])
    expect(() => parseBackup(JSON.stringify(old))).toThrow('checklistItems')
    expect(() => parseBackup(JSON.stringify({ ...old, checklistItems: [] }))).toThrow('checklistGroups')
  })
  it('가고 싶은 곳 전(DB v4) 백업은 장소를 빈 목록으로 읽고, 그 뒤 백업에 목록이 없으면 거절한다 (D-133)', () => {
    const { savedPlaces: _drop, ...old } = ok
    expect(parseBackup(JSON.stringify({ ...old, dbVersion: 4 })).savedPlaces).toEqual([])
    expect(parseBackup(JSON.stringify({ ...old, dbVersion: 3, checklistItems: undefined, checklistGroups: undefined })).savedPlaces).toEqual([])
    expect(() => parseBackup(JSON.stringify(old))).toThrow('savedPlaces')
  })
  it('같은 버전 백업은 받는다', () => {
    expect(parseBackup(JSON.stringify(ok)).app).toBe('tripcount')
  })
})

describe('backupOverdue', () => {
  const now = new Date('2026-12-12T08:00:00Z')
  it('기록이 없으면 권하지 않는다', () => expect(backupOverdue(null, false, now)).toBe(false))
  it('기록이 있는데 백업한 적이 없으면 권한다', () => expect(backupOverdue(null, true, now)).toBe(true))
  it('7일이 지나면 권한다', () => {
    expect(backupOverdue('2026-12-06T08:00:00Z', true, now)).toBe(false)
    expect(backupOverdue('2026-12-05T07:59:00Z', true, now)).toBe(true)
  })
})

describe('lastProtectedAt — 공유 맞추기도 백업으로 친다 (D-81)', () => {
  const trip2: Trip = { ...trip, id: 't2', name: '타이베이' }
  async function shared(tripId: string, lastSyncedAt: string): Promise<void> {
    await db.put('settings', { key: shareKey(tripId), value: { tripId, fileId: `file-${tripId}`, base: {}, lastSyncedAt } })
  }
  async function backedUpAt(at: string): Promise<void> {
    await db.put('settings', { key: LAST_BACKUP_KEY, value: at })
  }

  it('여행이 없으면 마지막 백업 시각 그대로', async () => {
    expect(await lastProtectedAt(db)).toBeNull()
    await backedUpAt('2026-12-01T00:00:00.000Z')
    expect(await lastProtectedAt(db)).toBe('2026-12-01T00:00:00.000Z')
  })

  it('백업한 적 없어도 공유로 맞췄으면 맞춘 시각', async () => {
    await db.put('trips', trip)
    expect(await lastProtectedAt(db)).toBeNull()
    await shared('t1', '2026-12-13T09:00:00.000Z')
    expect(await lastProtectedAt(db)).toBe('2026-12-13T09:00:00.000Z')
  })

  it('백업과 맞추기 중 나중 것을 본다', async () => {
    await db.put('trips', trip)
    await backedUpAt('2026-12-01T00:00:00.000Z')
    await shared('t1', '2026-12-13T09:00:00.000Z')
    expect(await lastProtectedAt(db)).toBe('2026-12-13T09:00:00.000Z')
    await backedUpAt('2026-12-14T00:00:00.000Z')
    expect(await lastProtectedAt(db)).toBe('2026-12-14T00:00:00.000Z')
  })

  it('공유하지 않은 여행이 있으면 그 여행은 백업 시각만 본다', async () => {
    await db.put('trips', trip)
    await db.put('trips', trip2)
    await shared('t1', '2026-12-13T09:00:00.000Z')
    expect(await lastProtectedAt(db)).toBeNull()
    await backedUpAt('2026-12-01T00:00:00.000Z')
    expect(await lastProtectedAt(db)).toBe('2026-12-01T00:00:00.000Z')
  })

  it('사진이 드라이브에 안 올라간 지출이 있으면 그 여행의 맞추기는 셈하지 않는다', async () => {
    await db.put('trips', trip)
    await db.put('expenses', expense('e1'))
    await db.put('receipts', receipt('r1', 'e1', [1, 2, 3]))
    await shared('t1', '2026-12-13T09:00:00.000Z')
    expect(await lastProtectedAt(db)).toBeNull()
    await db.put('expenses', { ...expense('e1'), receiptPhoto: { fileId: 'p1', url: 'https://drive.google.com/file/d/p1/view', receiptId: 'r1', deviceId: 'me' } })
    expect(await lastProtectedAt(db)).toBe('2026-12-13T09:00:00.000Z')
  })

  it('맞춘 지 7일이 넘으면 다시 권한다', async () => {
    await db.put('trips', trip)
    await shared('t1', '2026-12-04T00:00:00.000Z')
    expect(backupOverdue(await lastProtectedAt(db), true, new Date('2026-12-12T08:00:00Z'))).toBe(true)
  })
})

describe('normalizeClientId', () => {
  it('URL 모양으로 넣은 값을 맨몸 ID 로 고친다', () => {
    expect(normalizeClientId(' https://123-abc.apps.googleusercontent.com/ ')).toBe('123-abc.apps.googleusercontent.com')
    expect(normalizeClientId('123-abc.apps.googleusercontent.com')).toBe('123-abc.apps.googleusercontent.com')
  })
  it('비었으면 null', () => {
    expect(normalizeClientId(undefined)).toBeNull()
    expect(normalizeClientId('  ')).toBeNull()
  })
})

describe('projectNumberOf', () => {
  it('클라이언트 ID 앞 숫자를 Picker App ID(프로젝트 번호)로 쓴다', () => {
    expect(projectNumberOf('123456789012-abc123.apps.googleusercontent.com')).toBe('123456789012')
  })
})
