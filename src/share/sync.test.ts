// 공유 여행 맞추기 테스트 — 두 폰(각자 IndexedDB)이 메모리 드라이브의 공유 파일 하나로 기록을 주고받는다
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, describe, expect, it } from 'vitest'
import { openDB } from 'idb'
import { closeTripCountDB, DB_NAME, openTripCountDB, runMigrations, tripRange, type TripCountDatabase } from '../db/index.ts'
import type { Category, Expense, ScheduleItem, Trip } from '../db/schema.ts'
import { deleteExpense } from '../db/expenses.ts'
import { deleteScheduleItem, deleteTripCascade, importScheduleItems, listScheduleItems, moveScheduleItem, moveScheduleItemToDate, restoreScheduleItem, restoreScheduleSlots, undoUnschedule } from '../db/trips.ts'
import { entryKey, fingerprint } from './merge.ts'
import {
  getShareLink,
  joinSharedTrip,
  parseSharedFile,
  ShareFormatError,
  startSharing,
  syncSharedTrip,
  type ShareDrive,
  type SyncOptions,
} from './sync.ts'

class MemoryShareDrive implements ShareDrive {
  files = new Map<string, { name: string; text: string; version: number }>()
  writes = 0
  /** 다음 version() 호출 전에 끼어드는 다른 기기의 쓰기 */
  intrude: (() => void) | null = null
  private seq = 0
  async read(id: string): Promise<{ text: string; version: string }> {
    const f = this.get(id)
    return { text: f.text, version: String(f.version) }
  }
  async version(id: string): Promise<string> {
    const hook = this.intrude
    this.intrude = null
    hook?.()
    return String(this.get(id).version)
  }
  async write(id: string, text: string): Promise<void> {
    const f = this.get(id)
    this.writes++
    this.files.set(id, { ...f, text, version: f.version + 1 })
  }
  async create(name: string, text: string): Promise<string> {
    const id = `s${++this.seq}`
    this.files.set(id, { name, text, version: 1 })
    return id
  }
  private get(id: string): { name: string; text: string; version: number } {
    const f = this.files.get(id)
    if (f === undefined) throw new Error('404')
    return f
  }
}

// 폰마다 IndexedDB 를 따로 둔다. 바꿀 때 연결을 닫고 전역 indexedDB 를 갈아 끼운다
const phones = new Map<string, IDBFactory>()
async function phone(name: string): Promise<TripCountDatabase> {
  await closeTripCountDB()
  if (!phones.has(name)) phones.set(name, new IDBFactory())
  globalThis.indexedDB = phones.get(name)!
  return openTripCountDB()
}

afterEach(async () => {
  await closeTripCountDB()
  phones.clear()
})

let clock = 1_000_000
const opts = (device: string): SyncOptions => ({ now: () => (clock += 1000), newId: () => `dev-${device}` })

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

function expense(id: string, patch: Partial<Expense> = {}): Expense {
  return {
    id,
    tripId: 't1',
    amount: 1200,
    currency: 'JPY',
    paidBy: 'a',
    splitAmong: ['a', 'b'],
    categoryId: 'food',
    paymentMethod: 'card',
    phase: 'trip',
    spentAt: '2026-03-11T12:30',
    source: 'manual',
    createdAt: '2026-03-11T12:31',
    ...patch,
  }
}

const item: ScheduleItem = { id: 's1', tripId: 't1', date: '2026-03-11', title: '도톤보리', order: 0 }

/** A 폰에서 여행을 만들고 공유를 시작한 뒤, B 폰이 받는다 */
async function shared(drive: MemoryShareDrive): Promise<string> {
  const a = await phone('A')
  await a.put('trips', trip)
  await a.put('scheduleItems', item)
  await a.put('expenses', expense('e1', { scheduleItemId: 's1' }))
  const link = await startSharing(a, drive, 't1', opts('A'))
  const b = await phone('B')
  expect(await joinSharedTrip(b, drive, link.fileId, opts('B'))).toBe('t1')
  return link.fileId
}

describe('공유 시작과 받기', () => {
  it('B 폰이 받으면 여행·일정·지출이 그대로 들어온다', async () => {
    const drive = new MemoryShareDrive()
    const fileId = await shared(drive)
    const b = await phone('B')
    expect(await b.get('trips', 't1')).toEqual(trip)
    expect(await b.get('scheduleItems', 's1')).toEqual(item)
    expect(await b.get('expenses', 'e1')).toEqual(expense('e1', { scheduleItemId: 's1' }))
    expect((await getShareLink(b, 't1'))?.fileId).toBe(fileId)
    expect(drive.files.get(fileId)!.name).toBe('TripCount 공유 - 오사카.json')
  })

  it('지출이 쓰는 사용자 분류도 함께 온다', async () => {
    const drive = new MemoryShareDrive()
    const a = await phone('A')
    const cat: Category = { id: 'c-snack', name: '간식', icon: 'cup', color: '#123456', isDefault: false, order: 9 }
    await a.put('categories', cat)
    await a.put('trips', trip)
    await a.put('expenses', expense('e1', { categoryId: 'c-snack' }))
    const { fileId } = await startSharing(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await joinSharedTrip(b, drive, fileId, opts('B'))
    expect(await b.get('categories', 'c-snack')).toEqual(cat)
  })
})

describe('맞추기', () => {
  it('양쪽에서 다른 지출을 더하면 둘 다 양쪽에 생긴다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const a = await phone('A')
    await a.put('expenses', expense('ea'))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await b.put('expenses', expense('eb', { paidBy: 'b' }))
    const rb = await syncSharedTrip(b, drive, 't1', opts('B'))
    expect(rb.applied).toBe(1)
    expect((await b.getAllKeys('expenses')).sort()).toEqual(['e1', 'ea', 'eb'])
    const a2 = await phone('A')
    await syncSharedTrip(a2, drive, 't1', opts('A'))
    expect((await a2.getAllKeys('expenses')).sort()).toEqual(['e1', 'ea', 'eb'])
  })

  it('같은 지출을 둘이 고치면 나중에 고친 쪽을 따른다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const a = await phone('A')
    await a.put('expenses', expense('e1', { scheduleItemId: 's1', amount: 1500 }))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await b.put('expenses', expense('e1', { scheduleItemId: 's1', amount: 1800 }))
    await syncSharedTrip(b, drive, 't1', opts('B'))
    const a2 = await phone('A')
    await syncSharedTrip(a2, drive, 't1', opts('A'))
    expect((await a2.get('expenses', 'e1'))?.amount).toBe(1800)
  })

  it('일정에 넣은 좌표가 동행자 폰에도 맞춰진다 (v1-2)', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const a = await phone('A')
    await a.put('scheduleItems', { ...item, place: '도톤보리', lat: 34.6687, lng: 135.5013 })
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    const got = await b.get('scheduleItems', 's1')
    expect(got?.lat).toBe(34.6687)
    expect(got?.lng).toBe(135.5013)
  })

  it('지운 지출은 다른 폰에서도 지워지고 되살아나지 않는다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const b = await phone('B')
    await deleteExpense(b, 'e1')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    const a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect(await a.get('expenses', 'e1')).toBeUndefined()
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const b2 = await phone('B')
    await syncSharedTrip(b2, drive, 't1', opts('B'))
    expect(await b2.get('expenses', 'e1')).toBeUndefined()
  })

  it('지워진 일정에 붙은 지출은 미배정으로 돌아간다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const b = await phone('B')
    await b.delete('scheduleItems', 's1') // 지출은 그대로 일정을 가리키는 채로 둔다
    await syncSharedTrip(b, drive, 't1', opts('B'))
    const a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect(await a.get('scheduleItems', 's1')).toBeUndefined()
    expect((await a.get('expenses', 'e1'))?.scheduleItemId).toBeUndefined()
  })

  it('목록에서 지운 일정은 동행자 폰에서도 지워지고 지출은 미배정이 된다 (D-119)', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const a = await phone('A')
    await deleteScheduleItem(a, item, { id: 'wish', createdAt: '2026-12-26T20:00' })
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect(await b.get('scheduleItems', 's1')).toBeUndefined()
    expect((await b.get('expenses', 'e1'))?.scheduleItemId).toBeUndefined()
  })

  it('맞춘 뒤 되돌린 일정은 동행자 폰에도 지출이 붙은 채로 되살아난다 (D-119)', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const a = await phone('A')
    const { detached } = await deleteScheduleItem(a, item, { id: 'wish', createdAt: '2026-12-26T20:00' })
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect(await b.get('scheduleItems', 's1')).toBeUndefined()
    const a2 = await phone('A')
    await restoreScheduleItem(a2, item, detached)
    await syncSharedTrip(a2, drive, 't1', opts('A'))
    const b2 = await phone('B')
    await syncSharedTrip(b2, drive, 't1', opts('B'))
    expect(await b2.get('scheduleItems', 's1')).toEqual(item)
    expect((await b2.get('expenses', 'e1'))?.scheduleItemId).toBe('s1')
  })

  it('지운 일정의 장소는 동행자 폰의 가고 싶은 곳에도 들어가고, 되돌리면 거기서도 빠진다 (D-152)', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const a = await phone('A')
    const spot = { ...item, id: 's9', title: '야경', place: '포트타워', lat: 34.6826, lng: 135.1867 }
    await a.put('scheduleItems', spot)
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const { detached, wishId } = await deleteScheduleItem(a, spot, { id: 'wish', createdAt: '2026-12-26T20:00' })
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect(await b.get('scheduleItems', 's9')).toBeUndefined()
    expect(await b.get('savedPlaces', 'wish')).toMatchObject({ title: '야경', place: '포트타워', lat: 34.6826, lng: 135.1867 })
    const a2 = await phone('A')
    await undoUnschedule(a2, spot, detached, wishId)
    await syncSharedTrip(a2, drive, 't1', opts('A'))
    const b2 = await phone('B')
    await syncSharedTrip(b2, drive, 't1', opts('B'))
    expect(await b2.get('scheduleItems', 's9')).toEqual(spot)
    expect(await b2.get('savedPlaces', 'wish')).toBeUndefined()
  })

  it('바뀐 게 없으면 파일을 다시 쓰지 않는다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const before = drive.writes
    const r = await syncSharedTrip(a, drive, 't1', opts('A'))
    expect(r).toEqual({ applied: 0, wrote: false })
    expect(drive.writes).toBe(before)
  })

  it('읽은 뒤 다른 폰이 먼저 쓰면 다시 읽고 합쳐 둘 다 남긴다', async () => {
    const drive = new MemoryShareDrive()
    const fileId = await shared(drive)
    // B 가 eb 를 더해 먼저 맞춰 둔 파일 내용을 미리 만든다
    const b = await phone('B')
    await b.put('expenses', expense('eb'))
    await syncSharedTrip(b, drive, 't1', opts('B'))
    const afterB = drive.files.get(fileId)!
    // 파일을 B 이전으로 돌려 두고, A 가 읽은 직후 B 의 쓰기가 끼어들게 한다
    const a = await phone('A')
    const beforeB = JSON.parse(afterB.text) as { entries: Record<string, unknown> }
    delete beforeB.entries['expense:eb']
    drive.files.set(fileId, { ...afterB, text: JSON.stringify(beforeB), version: 10 })
    drive.intrude = () => drive.files.set(fileId, { ...afterB, version: 11 })
    await a.put('expenses', expense('ea'))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect((await a.getAllKeys('expenses')).sort()).toEqual(['e1', 'ea', 'eb'])
    const file = parseSharedFile(drive.files.get(fileId)!.text)
    expect(Object.keys(file.entries).filter((k) => k.startsWith('expense:')).sort()).toEqual(['expense:e1', 'expense:ea', 'expense:eb'])
  })

  it('다른 여행의 기록은 파일에 있어도 받지 않는다', async () => {
    const drive = new MemoryShareDrive()
    const fileId = await shared(drive)
    const f = drive.files.get(fileId)!
    const file = JSON.parse(f.text) as { entries: Record<string, unknown> }
    file.entries['expense:x'] = { kind: 'expense', id: 'x', t: 9e15, d: 'evil', data: expense('x', { tripId: 'other' }) }
    drive.files.set(fileId, { ...f, text: JSON.stringify(file), version: f.version + 1 })
    const a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect(await a.get('expenses', 'x')).toBeUndefined()
  })

  it('여행을 이 폰에서 지우면 공유 연결도 사라지고 동행자 기록은 남는다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const a = await phone('A')
    await deleteTripCascade(a, 't1')
    expect(await getShareLink(a, 't1')).toBeUndefined()
    const b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect(await b.get('trips', 't1')).toEqual(trip)
    expect(await b.get('expenses', 'e1')).toBeDefined()
  })
})

describe('일정 순서 (D-55)', () => {
  // 순서 끌기 전 앱이 보던 순서는 시간 → order: s1(09:00), s2(15:00), s3(시간 없음)
  const legacy: ScheduleItem[] = [
    { id: 's1', tripId: 't1', date: '2026-03-11', title: '아침', startTime: '09:00', order: 5 },
    { id: 's2', tripId: 't1', date: '2026-03-11', title: '저녁', startTime: '15:00', order: 3 },
    { id: 's3', tripId: 't1', date: '2026-03-11', title: '쇼핑', order: 4 },
  ]

  /** 순서 끌기 전 앱(DB v2)이 쓴 공유 파일 */
  function legacyFile(): string {
    const entries: Record<string, unknown> = { [entryKey('trip', 't1')]: { kind: 'trip', id: 't1', t: 100, d: 'dev-old', data: trip } }
    for (const it of legacy) entries[entryKey('schedule', it.id)] = { kind: 'schedule', id: it.id, t: 100, d: 'dev-old', data: it }
    return JSON.stringify({ app: 'tripcount', format: 'shared-trip', version: 1, dbVersion: 2, tripId: 't1', tripName: trip.name, updatedAt: '', entries })
  }

  /** 앱을 올리기 전 폰 — DB v2 에 옛 순서 그대로, 그 파일과 맞춘 기준까지 들고 있다 */
  async function oldPhone(name: string, fileId: string): Promise<void> {
    await closeTripCountDB()
    const factory = new IDBFactory()
    phones.set(name, factory)
    globalThis.indexedDB = factory
    const db = await openDB(DB_NAME, 2, { upgrade: (d, o, n, tx) => runMigrations(d, tx, o, n ?? 2) })
    await db.put('trips', trip)
    const base: Record<string, unknown> = { [entryKey('trip', 't1')]: { t: 100, d: 'dev-old', h: fingerprint(trip) } }
    for (const it of legacy) {
      await db.put('scheduleItems', it)
      base[entryKey('schedule', it.id)] = { t: 100, d: 'dev-old', h: fingerprint(it) }
    }
    await db.put('settings', { key: 'share.trip.t1', value: { tripId: 't1', fileId, base } })
    db.close()
  }

  const order = async (db: TripCountDatabase): Promise<string[]> => (await listScheduleItems(db, 't1')).map((i) => i.id)

  it('끌어 바꾼 순서가 동행자 폰에도 맞춰진다', async () => {
    const drive = new MemoryShareDrive()
    const a = await phone('A')
    await a.put('trips', trip)
    for (const [i, it] of legacy.entries()) await a.put('scheduleItems', { ...it, order: i })
    const { fileId } = await startSharing(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await joinSharedTrip(b, drive, fileId, opts('B'))

    const a2 = await phone('A')
    await moveScheduleItem(a2, 't1', 's3', 0)
    expect(await order(a2)).toEqual(['s3', 's1', 's2'])
    await syncSharedTrip(a2, drive, 't1', opts('A'))
    const b2 = await phone('B')
    await syncSharedTrip(b2, drive, 't1', opts('B'))
    expect(await order(b2)).toEqual(['s3', 's1', 's2'])
  })

  it('끌어 바뀐 시간도 동행자 폰에 맞춰진다 (D-97)', async () => {
    const drive = new MemoryShareDrive()
    const a = await phone('A')
    await a.put('trips', trip)
    for (const [i, it] of legacy.entries()) await a.put('scheduleItems', { ...it, order: i })
    const { fileId } = await startSharing(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await joinSharedTrip(b, drive, fileId, opts('B'))

    const a2 = await phone('A')
    await moveScheduleItem(a2, 't1', 's2', 0)
    await syncSharedTrip(a2, drive, 't1', opts('A'))
    const b2 = await phone('B')
    await syncSharedTrip(b2, drive, 't1', opts('B'))
    const times = (await listScheduleItems(b2, 't1')).map((i) => `${i.id}@${i.startTime ?? '-'}`)
    expect(times).toEqual(['s2@09:00', 's1@15:00', 's3@-'])
  })

  it('날짜 칩에 놓아 다른 날로 옮긴 일정이 동행자 폰에도 같은 순서로 맞춰지고, 되돌리기도 맞춰진다 (D-121)', async () => {
    const drive = new MemoryShareDrive()
    const a = await phone('A')
    await a.put('trips', trip)
    for (const [i, it] of legacy.entries()) await a.put('scheduleItems', { ...it, order: i })
    const nextDay: ScheduleItem[] = [
      { id: 'n1', tripId: 't1', date: '2026-03-12', title: '항구', startTime: '10:00', order: 0 },
      { id: 'n2', tripId: 't1', date: '2026-03-12', title: '야경', startTime: '19:00', order: 1 },
    ]
    for (const it of nextDay) await a.put('scheduleItems', it)
    const { fileId } = await startSharing(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await joinSharedTrip(b, drive, fileId, opts('B'))

    const days = async (db: TripCountDatabase): Promise<string[]> => (await listScheduleItems(db, 't1')).map((i) => `${i.date.slice(8)}:${i.id}@${i.startTime ?? '-'}`)
    const a2 = await phone('A')
    // 15시 저녁을 다음 날로 — 시간은 그대로, 그날 10시와 19시 사이에 들어간다
    const before = await moveScheduleItemToDate(a2, 't1', 's2', '2026-03-12')
    expect(before?.date).toBe('2026-03-11')
    const onA = await days(a2)
    expect(onA).toEqual(['11:s1@09:00', '11:s3@-', '12:n1@10:00', '12:s2@15:00', '12:n2@19:00'])
    await syncSharedTrip(a2, drive, 't1', opts('A'))
    const b2 = await phone('B')
    await syncSharedTrip(b2, drive, 't1', opts('B'))
    expect(await days(b2)).toEqual(onA)

    const a3 = await phone('A')
    await restoreScheduleSlots(a3, [before!])
    const restored = ['11:s1@09:00', '11:s2@15:00', '11:s3@-', '12:n1@10:00', '12:n2@19:00']
    expect(await days(a3)).toEqual(restored)
    await syncSharedTrip(a3, drive, 't1', opts('A'))
    const b3 = await phone('B')
    await syncSharedTrip(b3, drive, 't1', opts('B'))
    expect(await days(b3)).toEqual(restored)
  })

  it('같은 날 칩에 놓으면 아무것도 쓰지 않는다 (D-121)', async () => {
    const a = await phone('A')
    await a.put('trips', trip)
    for (const [i, it] of legacy.entries()) await a.put('scheduleItems', { ...it, order: i })
    expect(await moveScheduleItemToDate(a, 't1', 's2', '2026-03-11')).toBeNull()
    expect(await order(a)).toEqual(['s1', 's2', 's3'])
  })

  it('가져온 일정(더하기·고치기)이 동행자 폰에도 맞춰진다 (D-90)', async () => {
    const drive = new MemoryShareDrive()
    const a = await phone('A')
    await a.put('trips', trip)
    for (const [i, it] of legacy.entries()) await a.put('scheduleItems', { ...it, order: i })
    const { fileId } = await startSharing(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await joinSharedTrip(b, drive, fileId, opts('B'))

    const a2 = await phone('A')
    const s1 = legacy[0]!
    let n = 0
    await importScheduleItems(a2, 't1', [{ id: 's1', date: s1.date, title: '고친 이름', startTime: '08:00' }, { date: s1.date, title: '새 일정' }], () => `n${++n}`)
    await syncSharedTrip(a2, drive, 't1', opts('A'))
    const onA = await order(a2)
    const b2 = await phone('B')
    await syncSharedTrip(b2, drive, 't1', opts('B'))
    const got = await listScheduleItems(b2, 't1')
    expect(got.find((i) => i.id === 's1')).toMatchObject({ title: '고친 이름', startTime: '08:00' })
    expect(got.find((i) => i.id === 'n1')?.title).toBe('새 일정')
    expect(got.map((i) => i.id)).toEqual(onA)
  })

  it('옛 파일을 처음 받는 폰은 보던 순서 그대로 받는다', async () => {
    const drive = new MemoryShareDrive()
    const fileId = await drive.create('x', legacyFile())
    const a = await phone('A')
    await joinSharedTrip(a, drive, fileId, opts('A'))
    expect(await order(a)).toEqual(['s1', 's2', 's3'])
    expect((await a.getAllFromIndex('scheduleItems', 'by-trip-date', tripRange('t1'))).map((i) => i.order).sort()).toEqual([0, 1, 2])
  })

  it('앱을 올린 폰이 맞춰도 아무것도 고친 것으로 올라가지 않는다', async () => {
    const drive = new MemoryShareDrive()
    const fileId = await drive.create('x', legacyFile())
    await oldPhone('B', fileId)
    const b = await phone('B') // 여기서 v3 마이그레이션
    expect(await order(b)).toEqual(['s1', 's2', 's3'])
    const r = await syncSharedTrip(b, drive, 't1', opts('B'))
    expect(r).toEqual({ applied: 0, wrote: false })
  })

  it('앱을 늦게 올린 폰이 동행자가 끌어 바꾼 순서를 되돌리지 않는다', async () => {
    const drive = new MemoryShareDrive()
    const fileId = await drive.create('x', legacyFile())
    // A 는 새 앱으로 받고 순서를 바꿔 맞춘다
    const a = await phone('A')
    await joinSharedTrip(a, drive, fileId, opts('A'))
    await moveScheduleItem(a, 't1', 's3', 0)
    await syncSharedTrip(a, drive, 't1', opts('A'))
    // B 는 옛 앱으로 마지막에 맞춘 상태에서 앱을 올린다
    await oldPhone('B', fileId)
    const b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect(await order(b)).toEqual(['s3', 's1', 's2'])
    const a2 = await phone('A')
    await syncSharedTrip(a2, drive, 't1', opts('A'))
    expect(await order(a2)).toEqual(['s3', 's1', 's2'])
  })
})

describe('파일 검사', () => {
  it('TripCount 공유 파일이 아니면 거부한다', () => {
    expect(() => parseSharedFile('{"app":"x"}')).toThrow(ShareFormatError)
    expect(() => parseSharedFile('nope')).toThrow(ShareFormatError)
  })

  it('이 앱보다 새 DB 버전에서 쓴 파일은 거부한다', () => {
    const text = JSON.stringify({ app: 'tripcount', format: 'shared-trip', version: 1, dbVersion: 999, tripId: 't', tripName: '', updatedAt: '', entries: {} })
    expect(() => parseSharedFile(text)).toThrow(/새 버전/)
  })
})

describe('가고 싶은 곳 맞추기 (D-133)', () => {
  const place = { id: 'p1', tripId: 't1', title: '포트타워', place: '神戸ポートタワー', lat: 34.6826, lng: 135.1867, order: 0, createdAt: '2026-12-20T21:00' }

  it('A 폰에서 모은 장소가 B 폰에 들어오고, B 폰에서 일정에 넣어 빠지면 A 폰에서도 빠진다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    let a = await phone('A')
    await a.put('savedPlaces', place)
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect(await b.get('savedPlaces', 'p1')).toEqual(place)

    // B 폰이 일정으로 옮겼다: 일정이 생기고 장소가 빠진다
    await b.put('scheduleItems', { id: 's9', tripId: 't1', date: '2026-03-11', title: '포트타워', place: '神戸ポートタワー', lat: 34.6826, lng: 135.1867, order: 9 })
    await b.delete('savedPlaces', 'p1')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect(await a.get('savedPlaces', 'p1')).toBeUndefined()
    expect((await a.get('scheduleItems', 's9'))?.title).toBe('포트타워')
  })
})

describe('준비물 맞추기 (F-18, D-85)', () => {
  const check = (id: string, text: string, order: number) => ({ id, tripId: 't1', text, done: false, order, createdAt: '2026-03-01T10:00' })

  it('A 폰에서 넣은 준비물이 B 폰에 들어오고, 두 폰이 다른 항목을 동시에 체크해도 둘 다 남는다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    let a = await phone('A')
    await a.put('checklistItems', check('c1', '여권', 0))
    await a.put('checklistItems', check('c2', '충전기', 1))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    let b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect((await b.get('checklistItems', 'c2'))?.text).toBe('충전기')

    // 서로 맞추기 전에 A 는 여권, B 는 충전기를 체크한다
    a = await phone('A')
    await a.put('checklistItems', { ...check('c1', '여권', 0), done: true })
    b = await phone('B')
    await b.put('checklistItems', { ...check('c2', '충전기', 1), done: true })
    a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    for (const name of ['A', 'B']) {
      const db = await phone(name)
      expect((await db.getAll('checklistItems')).map((i) => [i.id, i.done])).toEqual([
        ['c1', true],
        ['c2', true],
      ])
    }
  })

  it('B 폰에서 지운 준비물은 A 폰에서도 지워진다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    let a = await phone('A')
    await a.put('checklistItems', check('c1', '여권', 0))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    await b.delete('checklistItems', 'c1')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect(await a.get('checklistItems', 'c1')).toBeUndefined()
  })

  it('그룹도 맞춰지고, 이름을 바꾸거나 지운 것이 다른 폰에도 간다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const group = { id: 'g1', tripId: 't1', name: '서류', order: 0, createdAt: '2026-03-01T10:00' }
    let a = await phone('A')
    await a.put('checklistGroups', group)
    await a.put('checklistItems', { ...check('c1', '여권', 0), groupId: 'g1' })
    await syncSharedTrip(a, drive, 't1', opts('A'))
    let b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect((await b.get('checklistGroups', 'g1'))?.name).toBe('서류')
    expect((await b.get('checklistItems', 'c1'))?.groupId).toBe('g1')

    await b.put('checklistGroups', { ...group, name: '서류·표' })
    await syncSharedTrip(b, drive, 't1', opts('B'))
    a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect((await a.get('checklistGroups', 'g1'))?.name).toBe('서류·표')

    await a.delete('checklistGroups', 'g1')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect(await b.get('checklistGroups', 'g1')).toBeUndefined()
  })

  it('다른 그룹이나 기타로 옮긴 항목이 다른 폰에서도 옮겨진다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    const g1 = { id: 'g1', tripId: 't1', name: '서류', order: 0, createdAt: '2026-03-01T10:00' }
    const g2 = { ...g1, id: 'g2', name: '생활', order: 1 }
    let a = await phone('A')
    await a.put('checklistGroups', g1)
    await a.put('checklistGroups', g2)
    await a.put('checklistItems', { ...check('c1', '여권', 0), groupId: 'g1' })
    await syncSharedTrip(a, drive, 't1', opts('A'))
    let b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))

    await b.put('checklistItems', { ...check('c1', '여권', 0), groupId: 'g2' })
    await syncSharedTrip(b, drive, 't1', opts('B'))
    a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect((await a.get('checklistItems', 'c1'))?.groupId).toBe('g2')

    // 기타로 옮기면 그룹 표시가 빠진 채로 간다
    await a.put('checklistItems', check('c1', '여권', 0))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    const moved = await b.get('checklistItems', 'c1')
    expect(moved?.text).toBe('여권')
    expect(moved !== undefined && 'groupId' in moved).toBe(false)
  })
})

describe("'나만' 준비물 (D-107)", () => {
  const check = (id: string, text: string, order: number) => ({ id, tripId: 't1', text, done: false, order, createdAt: '2026-03-01T10:00' })
  const fileText = (drive: MemoryShareDrive, fileId: string): string => drive.files.get(fileId)!.text

  it('나만 항목은 공유 파일에 올라가지 않고 동행자 폰에도 들어오지 않는다', async () => {
    const drive = new MemoryShareDrive()
    const fileId = await shared(drive)
    const a = await phone('A')
    await a.put('checklistItems', check('c1', '어댑터', 0))
    await a.put('checklistItems', { ...check('c2', '내 약', 1), mine: true })
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect(fileText(drive, fileId)).not.toContain('내 약')
    const b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect((await b.getAll('checklistItems')).map((i) => i.id)).toEqual(['c1'])
  })

  it('처음 공유를 시작할 때도 나만 항목은 빠진다', async () => {
    const drive = new MemoryShareDrive()
    const a = await phone('A')
    await a.put('trips', trip)
    await a.put('checklistItems', { ...check('c1', '내 약', 0), mine: true })
    const link = await startSharing(a, drive, 't1', opts('A'))
    expect(fileText(drive, link.fileId)).not.toContain('내 약')
  })

  it('함께였던 항목을 나만으로 바꾸면 동행자 폰에는 그대로 남고, 계속 맞춰도 파일을 다시 쓰지 않는다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    let a = await phone('A')
    await a.put('checklistItems', check('c1', '여권', 0))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    let b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))

    a = await phone('A')
    await a.put('checklistItems', { ...check('c1', '여권', 0), mine: true, done: true })
    expect((await syncSharedTrip(a, drive, 't1', opts('A'))).wrote).toBe(false)
    b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect(await b.get('checklistItems', 'c1')).toEqual(check('c1', '여권', 0))

    const writes = drive.writes
    a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect(drive.writes).toBe(writes)
    expect(await a.get('checklistItems', 'c1')).toEqual({ ...check('c1', '여권', 0), mine: true, done: true })
  })

  it('동행자가 그 항목을 고치거나 지워도 내 나만 항목은 그대로다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    let a = await phone('A')
    await a.put('checklistItems', check('c1', '여권', 0))
    await a.put('checklistItems', check('c2', '충전기', 1))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    let b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))

    a = await phone('A')
    await a.put('checklistItems', { ...check('c1', '여권', 0), mine: true })
    await a.put('checklistItems', { ...check('c2', '충전기', 1), mine: true })
    await syncSharedTrip(a, drive, 't1', opts('A'))
    b = await phone('B')
    await b.put('checklistItems', { ...check('c1', '여권·사본', 0), done: true })
    await b.delete('checklistItems', 'c2')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    a = await phone('A')
    await syncSharedTrip(a, drive, 't1', opts('A'))
    expect(await a.get('checklistItems', 'c1')).toEqual({ ...check('c1', '여권', 0), mine: true })
    expect(await a.get('checklistItems', 'c2')).toEqual({ ...check('c2', '충전기', 1), mine: true })
  })

  it('나만을 함께로 바꾸면 동행자 폰에 들어간다. 동행자가 지웠던 항목이어도 다시 들어간다', async () => {
    const drive = new MemoryShareDrive()
    await shared(drive)
    let a = await phone('A')
    await a.put('checklistItems', { ...check('c1', '우산', 0), mine: true })
    await a.put('checklistItems', check('c2', '여권', 1))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    let b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))

    // c2: A 가 나만으로 돌린 사이 B 가 지운다
    a = await phone('A')
    await a.put('checklistItems', { ...check('c2', '여권', 1), mine: true })
    await syncSharedTrip(a, drive, 't1', opts('A'))
    b = await phone('B')
    await b.delete('checklistItems', 'c2')
    await syncSharedTrip(b, drive, 't1', opts('B'))

    a = await phone('A')
    await a.put('checklistItems', check('c1', '우산', 0))
    await a.put('checklistItems', check('c2', '여권', 1))
    await syncSharedTrip(a, drive, 't1', opts('A'))
    b = await phone('B')
    await syncSharedTrip(b, drive, 't1', opts('B'))
    expect((await b.getAll('checklistItems')).map((i) => i.text).sort()).toEqual(['여권', '우산'])
  })

  it('공유받는 폰에 같은 여행의 나만 항목이 있어도 그대로 남는다', async () => {
    const drive = new MemoryShareDrive()
    const a = await phone('A')
    await a.put('trips', trip)
    await a.put('checklistItems', check('c1', '어댑터', 0))
    const link = await startSharing(a, drive, 't1', opts('A'))
    const b = await phone('B')
    await b.put('trips', trip)
    await b.put('checklistItems', { ...check('c9', '내 약', 0), mine: true })
    await joinSharedTrip(b, drive, link.fileId, opts('B'))
    expect((await b.getAll('checklistItems')).map((i) => i.id).sort()).toEqual(['c1', 'c9'])
    expect(fileText(drive, link.fileId)).not.toContain('내 약')
  })
})
