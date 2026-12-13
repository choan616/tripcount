// 영수증 사진 공유 테스트 — 메모리 드라이브로 올리기·보기 권한·사진 링크·옛 파일 지우기를 본다 (D-61)
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeTripCountDB, openTripCountDB, type TripCountDatabase } from '../db/index.ts'
import type { Expense, Receipt, Trip } from '../db/schema.ts'
import { deleteExpense } from '../db/expenses.ts'
import { formToExpense, expenseToForm } from '../expense/form.ts'
import { getUploadedPhotos, grantUploadedPhotos, photoFileName, pushReceiptPhotos, type PhotoDrive } from './photos.ts'
import { shareKey, type ShareLink } from './sync.ts'

class MemoryPhotoDrive implements PhotoDrive {
  files = new Map<string, { name: string; readers: string[] }>()
  deleted: string[] = []
  emails = ['friend@example.com']
  failGrant = false
  private seq = 0
  async upload(name: string): Promise<{ fileId: string; url: string }> {
    const fileId = `p${++this.seq}`
    this.files.set(fileId, { name, readers: [] })
    return { fileId, url: `https://drive.example/${fileId}` }
  }
  async deleteFile(fileId: string): Promise<void> {
    this.files.delete(fileId)
    this.deleted.push(fileId)
  }
  async grantReader(fileId: string, email: string): Promise<void> {
    if (this.failGrant) throw new Error('권한 실패')
    this.files.get(fileId)!.readers.push(email)
  }
  async companionEmails(): Promise<string[]> {
    return [...this.emails]
  }
}

const trip: Trip = {
  id: 't1',
  name: '고베',
  countries: ['JP'],
  baseCurrency: 'JPY',
  homeCurrency: 'KRW',
  travelers: [
    { id: 'a', name: '나' },
    { id: 'b', name: '친구' },
  ],
  createdAt: '2026-12-01T10:00',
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
    spentAt: '2027-01-21T12:30',
    source: 'manual',
    createdAt: '2027-01-21T12:31',
    ...patch,
  }
}

function receipt(id: string, expenseId: string): Receipt {
  return {
    id,
    expenseId,
    image: new Blob(['jpeg'], { type: 'image/jpeg' }),
    ocrText: '',
    ocrConfidence: 0,
    parsedFields: {},
    createdAt: '2027-01-21T12:31',
  }
}

const opts = { newId: () => 'dev-A' }
let db: TripCountDatabase

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory()
  db = await openTripCountDB()
  await db.put('trips', trip)
  const link: ShareLink = { tripId: 't1', fileId: 'share-json', base: {} }
  await db.put('settings', { key: shareKey('t1'), value: link })
})

afterEach(async () => {
  await closeTripCountDB()
})

describe('영수증 사진 올리기', () => {
  it('사진이 있는 지출만 올리고, 동행자에게 보기 권한을 주고, 지출에 링크를 남긴다', async () => {
    const drive = new MemoryPhotoDrive()
    await db.put('expenses', expense('e1'))
    await db.put('expenses', expense('e2'))
    await db.put('receipts', receipt('r1', 'e1'))
    const r = await pushReceiptPhotos(db, drive, 't1', opts)
    expect(r).toEqual({ uploaded: 1, removed: 0, changed: 1 })
    const file = [...drive.files.values()][0]!
    expect(file.name).toBe('TripCount 영수증 - 고베 - r1.jpg')
    expect(file.readers).toEqual(['friend@example.com'])
    expect((await db.get('expenses', 'e1'))!.receiptPhoto).toEqual({ fileId: 'p1', url: 'https://drive.example/p1', receiptId: 'r1', deviceId: 'dev-A' })
    expect((await db.get('expenses', 'e2'))!.receiptPhoto).toBeUndefined()
  })

  it('두 번째는 아무것도 하지 않는다', async () => {
    const drive = new MemoryPhotoDrive()
    await db.put('expenses', expense('e1'))
    await db.put('receipts', receipt('r1', 'e1'))
    await pushReceiptPhotos(db, drive, 't1', opts)
    expect(await pushReceiptPhotos(db, drive, 't1', opts)).toEqual({ uploaded: 0, removed: 0, changed: 0 })
    expect(drive.files.size).toBe(1)
  })

  it('사진을 바꾸면 새로 올리고 옛 파일을 지운다', async () => {
    const drive = new MemoryPhotoDrive()
    await db.put('expenses', expense('e1'))
    await db.put('receipts', receipt('r1', 'e1'))
    await pushReceiptPhotos(db, drive, 't1', opts)
    await db.delete('receipts', 'r1')
    await db.put('receipts', receipt('r2', 'e1'))
    expect(await pushReceiptPhotos(db, drive, 't1', opts)).toEqual({ uploaded: 1, removed: 1, changed: 1 })
    expect(drive.deleted).toEqual(['p1'])
    expect((await db.get('expenses', 'e1'))!.receiptPhoto?.receiptId).toBe('r2')
    expect(Object.keys(await getUploadedPhotos(db, 't1'))).toEqual(['r2'])
  })

  it('사진을 떼면 링크를 지우고 파일도 지운다', async () => {
    const drive = new MemoryPhotoDrive()
    await db.put('expenses', expense('e1'))
    await db.put('receipts', receipt('r1', 'e1'))
    await pushReceiptPhotos(db, drive, 't1', opts)
    await db.delete('receipts', 'r1')
    expect(await pushReceiptPhotos(db, drive, 't1', opts)).toEqual({ uploaded: 0, removed: 1, changed: 1 })
    expect((await db.get('expenses', 'e1'))!.receiptPhoto).toBeUndefined()
    expect(drive.files.size).toBe(0)
  })

  it('지출을 지우면 올린 파일을 지운다', async () => {
    const drive = new MemoryPhotoDrive()
    await db.put('expenses', expense('e1'))
    await db.put('receipts', receipt('r1', 'e1'))
    await pushReceiptPhotos(db, drive, 't1', opts)
    await deleteExpense(db, 'e1')
    expect(await pushReceiptPhotos(db, drive, 't1', opts)).toEqual({ uploaded: 0, removed: 1, changed: 0 })
    expect(drive.deleted).toEqual(['p1'])
  })

  it('다른 기기가 남긴 링크는 건드리지 않는다', async () => {
    const drive = new MemoryPhotoDrive()
    const other = { fileId: 'x9', url: 'https://drive.example/x9', receiptId: 'rx', deviceId: 'dev-B' }
    await db.put('expenses', expense('e1', { receiptPhoto: other }))
    await db.put('expenses', expense('e2', { receiptPhoto: { ...other, receiptId: 'ry' } }))
    await db.put('receipts', receipt('r1', 'e1'))
    expect(await pushReceiptPhotos(db, drive, 't1', opts)).toEqual({ uploaded: 0, removed: 0, changed: 0 })
    expect((await db.get('expenses', 'e1'))!.receiptPhoto).toEqual(other)
    expect(drive.files.size).toBe(0)
  })

  it('보기 권한을 못 주면 올린 파일을 지우고 다음에 다시 올린다', async () => {
    const drive = new MemoryPhotoDrive()
    drive.failGrant = true
    await db.put('expenses', expense('e1'))
    await db.put('receipts', receipt('r1', 'e1'))
    await expect(pushReceiptPhotos(db, drive, 't1', opts)).rejects.toThrow('권한 실패')
    expect(drive.files.size).toBe(0)
    expect(await getUploadedPhotos(db, 't1')).toEqual({})
    drive.failGrant = false
    expect((await pushReceiptPhotos(db, drive, 't1', opts)).uploaded).toBe(1)
  })

  it('공유 중이 아닌 여행은 올리지 않는다', async () => {
    const drive = new MemoryPhotoDrive()
    await db.delete('settings', shareKey('t1'))
    await db.put('expenses', expense('e1'))
    await db.put('receipts', receipt('r1', 'e1'))
    expect(await pushReceiptPhotos(db, drive, 't1', opts)).toEqual({ uploaded: 0, removed: 0, changed: 0 })
  })

  it('나중에 초대한 동행자에게 이미 올린 사진의 보기 권한을 준다', async () => {
    const drive = new MemoryPhotoDrive()
    await db.put('expenses', expense('e1'))
    await db.put('receipts', receipt('r1', 'e1'))
    await pushReceiptPhotos(db, drive, 't1', opts)
    expect(await grantUploadedPhotos(db, drive, 't1', 'late@example.com')).toBe(1)
    expect(drive.files.get('p1')!.readers).toEqual(['friend@example.com', 'late@example.com'])
  })

  it('파일 이름의 확장자는 사진 형식을 따른다', () => {
    expect(photoFileName('고베', { id: 'abcdef123456', image: new Blob([], { type: 'image/png' }) })).toBe('TripCount 영수증 - 고베 - abcdef12.png')
  })
})

describe('지출 폼 저장', () => {
  it('폼으로 고쳐 저장해도 사진 링크가 남는다', () => {
    const existing = expense('e1', { receiptPhoto: { fileId: 'x9', url: 'u', receiptId: 'rx', deviceId: 'dev-B' } })
    const saved = formToExpense(expenseToForm(existing, 'KRW'), { id: 'e1', tripId: 't1', homeCurrency: 'KRW', now: '2027-01-21T13:00' }, existing)
    expect(saved.receiptPhoto).toEqual(existing.receiptPhoto)
  })
})
