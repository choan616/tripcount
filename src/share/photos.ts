// 공유 여행의 영수증 사진을 드라이브에 올리고 동행자에게 보기 권한을 준다 — 지출 기록에 사진 링크를 남겨 동행자 기기가 드라이브에서 연다 (D-61)
import { tripRange, type TripCountDatabase } from '../db/index.ts'
import type { Receipt, SharedReceiptPhoto } from '../db/schema.ts'
import { getDeviceId, getShareLink } from './sync.ts'

/** 기기마다 자기가 올린 사진을 적어 두는 settings 키. 사진을 바꾸거나 지우면 이 표로 옛 파일을 찾아 지운다 */
export const PHOTOS_KEY_PREFIX = 'share.photos.'

export function photosKey(tripId: string): string {
  return `${PHOTOS_KEY_PREFIX}${tripId}`
}

/** Receipt.id → 이 기기가 올린 드라이브 파일 */
export type UploadedPhotos = Record<string, { fileId: string; url: string }>

/** 사진 공유에 쓰는 드라이브 기능. 테스트는 메모리 구현으로 대신한다 */
export interface PhotoDrive {
  /** 공유 사진 폴더에 올리고 파일 id 와 드라이브에서 여는 주소를 돌려준다 */
  upload(name: string, image: Blob): Promise<{ fileId: string; url: string }>
  /** 이미 없으면(404) 조용히 넘어간다 */
  deleteFile(fileId: string): Promise<void>
  /** 보기 권한을 준다. 알림 메일은 보내지 않는다 */
  grantReader(fileId: string, email: string): Promise<void>
  /** 공유 여행 파일에 권한이 있는 사람들의 메일. 나는 뺀다 */
  companionEmails(shareFileId: string): Promise<string[]>
}

export interface PhotoPushResult {
  uploaded: number
  removed: number
  /** 사진 링크를 고친 지출 수. 0 이 아니면 한 번 더 맞춰 동행자에게 보낸다 */
  changed: number
}

const EXT: Readonly<Record<string, string>> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' }

export function photoFileName(tripName: string, receipt: Pick<Receipt, 'id' | 'image'>): string {
  return `TripCount 영수증 - ${tripName} - ${receipt.id.slice(0, 8)}.${EXT[receipt.image.type] ?? 'jpg'}`
}

export async function getUploadedPhotos(db: TripCountDatabase, tripId: string): Promise<UploadedPhotos> {
  const found = await db.get('settings', photosKey(tripId))
  return (found?.value as UploadedPhotos | undefined) ?? {}
}

async function saveUploadedPhotos(db: TripCountDatabase, tripId: string, photos: UploadedPhotos): Promise<void> {
  await db.put('settings', { key: photosKey(tripId), value: photos })
}

/** 지출 하나의 사진 링크만 바꾼다. 그사이 지출이 지워졌으면 아무것도 안 한다 */
async function setReceiptPhoto(db: TripCountDatabase, expenseId: string, photo: SharedReceiptPhoto | undefined): Promise<void> {
  const tx = db.transaction('expenses', 'readwrite')
  const current = await tx.store.get(expenseId)
  if (current !== undefined) {
    const { receiptPhoto: _old, ...rest } = current
    await tx.store.put(photo === undefined ? rest : { ...rest, receiptPhoto: photo })
  }
  await tx.done
}

/**
 * 이 기기의 영수증 사진을 공유 사진 폴더와 맞춘다.
 * - 사진이 있는데 아직 안 올렸으면 올리고, 동행자에게 보기 권한을 준 뒤 지출에 링크를 남긴다
 * - 사진을 바꿨거나 뗐거나 지출을 지웠으면 이 기기가 올린 옛 파일을 지우고 링크를 고친다
 * - 다른 기기가 남긴 링크는 건드리지 않는다(두 기기가 서로 덮어쓰지 않게)
 * 공유 중인 여행이 아니면 아무것도 안 한다
 */
export async function pushReceiptPhotos(db: TripCountDatabase, drive: PhotoDrive, tripId: string, options: { newId?: () => string } = {}): Promise<PhotoPushResult> {
  const result: PhotoPushResult = { uploaded: 0, removed: 0, changed: 0 }
  const link = await getShareLink(db, tripId)
  if (link === undefined) return result
  const trip = await db.get('trips', tripId)
  if (trip === undefined) return result
  const me = await getDeviceId(db, options.newId)
  const expenses = await db.getAllFromIndex('expenses', 'by-trip-spentAt', tripRange(tripId))
  const photos = await getUploadedPhotos(db, tripId)
  const localReceiptIds = new Set<string>()
  let emails: string[] | null = null

  for (const expense of expenses) {
    const receipt = (await db.getAllFromIndex('receipts', 'by-expense', expense.id))[0]
    if (receipt !== undefined) localReceiptIds.add(receipt.id)
    const current = expense.receiptPhoto
    if (current !== undefined && current.deviceId !== me) continue
    if (receipt === undefined) {
      if (current !== undefined) {
        await setReceiptPhoto(db, expense.id, undefined)
        result.changed++
      }
      continue
    }
    let uploaded = photos[receipt.id]
    if (uploaded === undefined) {
      emails ??= await drive.companionEmails(link.fileId)
      uploaded = await drive.upload(photoFileName(trip.name, receipt), receipt.image)
      try {
        for (const email of emails) await drive.grantReader(uploaded.fileId, email)
      } catch (e) {
        // 권한을 다 못 줬으면 올린 파일을 지워 다음 맞추기에서 처음부터 다시 한다
        await drive.deleteFile(uploaded.fileId).catch(() => {})
        throw e
      }
      photos[receipt.id] = uploaded
      await saveUploadedPhotos(db, tripId, photos)
      result.uploaded++
    }
    if (current?.receiptId === receipt.id && current.fileId === uploaded.fileId) continue
    await setReceiptPhoto(db, expense.id, { fileId: uploaded.fileId, url: uploaded.url, receiptId: receipt.id, deviceId: me })
    result.changed++
  }

  // 바꾼 사진·뗀 사진·지운 지출의 옛 파일
  for (const [receiptId, uploaded] of Object.entries(photos)) {
    if (localReceiptIds.has(receiptId)) continue
    await drive.deleteFile(uploaded.fileId)
    delete photos[receiptId]
    await saveUploadedPhotos(db, tripId, photos)
    result.removed++
  }
  return result
}

/** 나중에 초대한 동행자에게 이 기기가 이미 올린 사진의 보기 권한을 준다. 준 장수를 돌려준다 */
export async function grantUploadedPhotos(db: TripCountDatabase, drive: PhotoDrive, tripId: string, email: string): Promise<number> {
  const photos = Object.values(await getUploadedPhotos(db, tripId))
  for (const p of photos) await drive.grantReader(p.fileId, email)
  return photos.length
}
