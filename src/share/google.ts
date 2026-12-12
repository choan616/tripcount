// 화면이 쓰는 공유 동작 — 구글 연결을 확인한 뒤 공유 시작·받기·맞추기를 실제 드라이브로 부른다
import { setDriveLinked } from '../backup/backup.ts'
import { connect, googleShareDrive, inviteToSharedFile, isConnected, pickSharedFile } from '../backup/drive.ts'
import { openTripCountDB } from '../db/index.ts'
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

export async function inviteCompanion(fileId: string, email: string): Promise<void> {
  await inviteToSharedFile(fileId, email.trim(), joinUrl(fileId))
}

/** 맞추기. 구글 연결이 없으면 interactive 일 때만 연결 창을 띄우고, 아니면 null(조용히 건너뜀) */
export async function syncTrip(tripId: string, interactive: boolean): Promise<SyncResult | null> {
  if (!isConnected()) {
    if (!interactive || !(await ensureGoogle())) return null
  }
  return syncSharedTrip(await openTripCountDB(), googleShareDrive, tripId, options)
}

/** 공유받은 여행 파일을 Picker 로 골라 이 기기에 연다. 닫으면 null */
export async function openSharedTrip(fileId?: string): Promise<string | null> {
  if (!(await ensureGoogle())) return null
  const picked = await pickSharedFile(fileId)
  if (picked === null) return null
  return joinSharedTrip(await openTripCountDB(), googleShareDrive, picked, options)
}
