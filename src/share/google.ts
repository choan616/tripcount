// 화면이 쓰는 공유 동작 — 구글 연결을 확인한 뒤 공유 시작·받기·맞추기를 실제 드라이브로 부른다
import { setDriveLinked } from '../backup/backup.ts'
import { connect, googlePhotoDrive, googleShareDrive, inviteToSharedFile, isConnected, pickSharedFile } from '../backup/drive.ts'
import { openTripCountDB } from '../db/index.ts'
import { errorMessage } from '../ui/Status.tsx'
import { grantUploadedPhotos, pushReceiptPhotos } from './photos.ts'
import { joinSharedTrip, startSharing, syncSharedTrip, type ShareLink, type SyncResult } from './sync.ts'

const options = { now: () => Date.now() }

/** 토큰이 없으면 구글 화면을 띄워 받는다. 버튼 누르기 안에서 불러야 팝업이 뜬다. 창을 닫으면 false */
export async function ensureGoogle(): Promise<boolean> {
  if (isConnected()) return true
  const ok = await connect()
  if (ok) await setDriveLinked(await openTripCountDB(), true)
  return ok
}

/** 동행자에게 보내는 링크. 앱 첫 화면에서 이 파일을 여는 안내가 뜬다 */
export function joinUrl(fileId: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}?join=${encodeURIComponent(fileId)}`
}

export async function beginSharing(tripId: string): Promise<ShareLink> {
  return startSharing(await openTripCountDB(), googleShareDrive, tripId, options)
}

/** 동행자를 공유 파일에 초대하고, 이 기기가 이미 올린 영수증 사진의 보기 권한도 준다 (D-61) */
export async function inviteCompanion(tripId: string, fileId: string, email: string): Promise<void> {
  await inviteToSharedFile(fileId, email.trim(), joinUrl(fileId))
  try {
    await grantUploadedPhotos(await openTripCountDB(), googlePhotoDrive, tripId, email.trim().toLowerCase())
  } catch (e) {
    throw new Error(`초대는 했지만 영수증 사진 보기 권한을 다 주지 못했어요. ${errorMessage(e)}`)
  }
}

export interface TripSyncResult extends SyncResult {
  /** 영수증 사진 올리기가 실패했을 때의 까닭. 기록 맞추기는 끝났다 */
  photoError?: string
}

/**
 * 맞추기. 구글 연결이 없으면 interactive 일 때만 연결 창을 띄우고, 아니면 null(조용히 건너뜀).
 * 기록을 먼저 맞춘 뒤 영수증 사진을 올리고, 사진 링크가 바뀌었으면 한 번 더 맞춰 동행자에게 보낸다 (D-61)
 */
export async function syncTrip(tripId: string, interactive: boolean): Promise<TripSyncResult | null> {
  if (!isConnected()) {
    if (!interactive || !(await ensureGoogle())) return null
  }
  const db = await openTripCountDB()
  const first = await syncSharedTrip(db, googleShareDrive, tripId, options)
  let changed = 0
  let photoError: string | undefined
  try {
    changed = (await pushReceiptPhotos(db, googlePhotoDrive, tripId)).changed
  } catch (e) {
    photoError = errorMessage(e)
  }
  if (changed === 0) return photoError === undefined ? first : { ...first, photoError }
  const second = await syncSharedTrip(db, googleShareDrive, tripId, options)
  return { applied: first.applied + second.applied, wrote: first.wrote || second.wrote, ...(photoError === undefined ? {} : { photoError }) }
}

/** 공유받은 여행 파일을 Picker 로 골라 이 기기에 연다. 닫으면 null */
export async function openSharedTrip(fileId?: string): Promise<string | null> {
  if (!(await ensureGoogle())) return null
  const picked = await pickSharedFile(fileId)
  if (picked === null) return null
  return joinSharedTrip(await openTripCountDB(), googleShareDrive, picked, options)
}
