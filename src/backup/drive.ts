// 구글 로그인(GIS 토큰)과 드라이브 REST 호출 — 백업 폴더와 공유 여행 파일을 읽고 쓰고, 공유받은 파일은 Picker 로 고르고, 결산 CSV 를 구글 시트로 만든다 (yomenai googleDrive.ts 이식)
//
// gapi 클라이언트는 안 쓴다. GIS 로 얻은 토큰으로 Drive REST 를 fetch 로 부른다.
// 범위는 drive.file — 이 앱(같은 OAuth 클라이언트)이 만든 파일만 보이고 건드린다 (D-42).
// 클라이언트 ID 는 빌드 환경 변수에서만 읽는다. 시크릿은 쓰지 않는다 (D-45).

import type { PhotoDrive } from '../share/photos.ts'
import type { ShareDrive } from '../share/sync.ts'

/** URL 형태(`https://…/`)로 잘못 넣어도 맨몸 client_id 로 고친다. yomenai 에서 invalid_client 로 한 번 겪었다 */
export function normalizeClientId(raw: string | undefined): string | null {
  return raw?.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '') || null
}

const CLIENT_ID = normalizeClientId(import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const FOLDER_NAME = 'TripCount 백업'
/** 공유 여행 파일은 백업 폴더와 따로 둔다 — 백업의 정리 단계가 손대지 않게 (D-48) */
const SHARE_FOLDER_NAME = 'TripCount 공유'
/** 동행자에게 보여 줄 영수증 사진. 백업 폴더 사진과 따로 둔다 — 백업 정리 단계가 지우지 않게 (D-61) */
const PHOTO_FOLDER_NAME = 'TripCount 공유 사진'
/** 결산 CSV 로 만든 구글 시트를 모으는 폴더 (D-60) */
const EXPORT_FOLDER_NAME = 'TripCount 내보내기'
const GIS_SRC = 'https://accounts.google.com/gsi/client'
/** Picker 를 불러오는 구글 API 로더. 구글이 이 주소에서만 내준다 (D-50) */
const GAPI_SRC = 'https://apis.google.com/js/api.js'
/** Picker 는 API 키가 있어야 뜬다. 비밀값이 아니라 배포된 JS 에 보인다. 웹사이트 제한을 걸어 쓴다 (D-50) */
const API_KEY = (import.meta.env.VITE_GOOGLE_API_KEY as string | undefined)?.trim() || null
const DRIVE_API = 'https://www.googleapis.com/drive/v3'
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3'

/** 이 빌드에 구글 클라이언트 ID 가 들어 있나. 없으면 설정에서 연결 버튼을 막는다 */
export function hasGoogleClientId(): boolean {
  return CLIENT_ID !== null
}

/** 공유받은 여행을 열 수 있나(Picker 에 쓸 API 키까지 있나) */
export function canPickSharedFiles(): boolean {
  return CLIENT_ID !== null && API_KEY !== null
}

/** Picker 의 App ID 는 Cloud 프로젝트 번호다. OAuth 클라이언트 ID 의 앞 숫자가 그 번호다 */
export function projectNumberOf(clientId: string): string {
  return clientId.split('-')[0] ?? ''
}

export interface DriveFile {
  id: string
  name: string
  modifiedTime: string
}

/** 백업 로직이 쓰는 드라이브 기능. 테스트는 메모리 구현으로 대신한다 */
export interface BackupDrive {
  /** 백업 폴더의 파일 전부 */
  listFiles(): Promise<DriveFile[]>
  downloadText(fileId: string): Promise<string>
  downloadBlob(fileId: string): Promise<Blob>
  /** existingId 가 있으면 그 파일 내용을 바꾸고, 없으면 폴더에 새로 만든다 */
  upload(name: string, content: Blob, existingId?: string): Promise<void>
  /** 이미 없으면(404) 조용히 넘어간다 */
  deleteFile(fileId: string): Promise<void>
}

interface TokenResponse {
  access_token: string
  expires_in: number
  error?: string
}

interface TokenClient {
  requestAccessToken(opts: { prompt: string }): void
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(cfg: {
            client_id: string
            scope: string
            callback: (r: TokenResponse) => void
            /** 팝업을 닫거나 막혔을 때. 이때는 callback 이 안 불린다 */
            error_callback: (e: { type: string }) => void
          }): TokenClient
          revoke(token: string, cb: () => void): void
        }
      }
    }
  }
}

let tokenClient: TokenClient | null = null
let accessToken: string | null = null
let tokenExpiresAt = 0
let gisLoaded: Promise<void> | null = null
const folderIds = new Map<string, string>()
/** 진행 중인 토큰 요청의 결과를 받을 곳. 클라이언트는 한 번만 만들고 요청마다 이것만 바꾼다 */
let settle: ((ok: boolean) => void) | null = null

/** GIS 스크립트를 미리 받아 둔다. 버튼을 누른 뒤 받으면 그 사이에 팝업 허용(사용자 제스처)이 풀릴 수 있다 */
export function preloadGoogle(): Promise<void> {
  gisLoaded ??= new Promise<void>((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve()
      return
    }
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      gisLoaded = null // 다음 시도에서 다시 받는다
      reject(new Error('구글 로그인 스크립트를 받지 못했어요. 인터넷 연결을 확인해 주세요'))
    }
    document.head.appendChild(script)
  })
  return gisLoaded
}

export function isConnected(): boolean {
  return accessToken !== null && Date.now() < tokenExpiresAt
}

/**
 * 구글 계정으로 드라이브 권한 토큰을 받는다. 버튼 누르기 안에서 불러야 한다(팝업).
 * prompt '' — 처음이면 동의 화면, 전에 동의했으면 바로 또는 계정 고르기만 뜬다.
 * 사용자가 창을 닫거나 거절하면 false
 */
export async function connect(): Promise<boolean> {
  if (CLIENT_ID === null) throw new Error('이 빌드에는 구글 클라이언트 ID 가 없어요')
  await preloadGoogle()
  tokenClient ??= window.google!.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: SCOPE,
    callback: (resp) => {
      if (resp.error === undefined) {
        accessToken = resp.access_token
        tokenExpiresAt = Date.now() + (resp.expires_in - 60) * 1000 // 60초 여유
      }
      settle?.(resp.error === undefined)
      settle = null
    },
    error_callback: () => {
      settle?.(false)
      settle = null
    },
  })
  const client = tokenClient
  return new Promise<boolean>((resolve) => {
    settle?.(false) // 앞 요청이 답 없이 남아 있으면 끝낸다
    settle = resolve
    client.requestAccessToken({ prompt: '' })
  })
}

export function disconnect(): void {
  if (accessToken !== null && window.google) window.google.accounts.oauth2.revoke(accessToken, () => {})
  accessToken = null
  tokenExpiresAt = 0
  folderIds.clear()
}

function auth(extra?: Record<string, string>): HeadersInit {
  if (!isConnected()) throw new Error('구글 연결이 끊겼어요. 다시 연결해 주세요')
  return { Authorization: `Bearer ${accessToken}`, ...extra }
}

async function check(res: Response, what: string): Promise<Response> {
  if (res.ok) return res
  if (res.status === 401) {
    accessToken = null
    throw new Error('구글 연결이 끊겼어요. 다시 연결해 주세요')
  }
  throw new Error(`드라이브 ${what} 실패 (${res.status})`)
}

async function findOrCreateFolder(name: string = FOLDER_NAME): Promise<string> {
  const cached = folderIds.get(name)
  if (cached !== undefined) return cached
  const q = encodeURIComponent(`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)
  const found = (await (await check(await fetch(`${DRIVE_API}/files?q=${q}&fields=files(id)&spaces=drive`, { headers: auth() }), '폴더 찾기')).json()) as {
    files: { id: string }[]
  }
  if (found.files[0] !== undefined) {
    folderIds.set(name, found.files[0].id)
    return found.files[0].id
  }
  const created = (await (
    await check(
      await fetch(`${DRIVE_API}/files?fields=id`, {
        method: 'POST',
        headers: auth({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder' }),
      }),
      '폴더 만들기',
    )
  ).json()) as { id: string }
  folderIds.set(name, created.id)
  return created.id
}

async function listFiles(): Promise<DriveFile[]> {
  const parent = await findOrCreateFolder()
  const q = encodeURIComponent(`'${parent}' in parents and trashed=false`)
  const files: DriveFile[] = []
  let pageToken: string | undefined
  // 사진이 수백 장이면 한 쪽에 다 안 온다. 쪽 넘김 끝까지 받는다
  do {
    const page = pageToken === undefined ? '' : `&pageToken=${encodeURIComponent(pageToken)}`
    const body = (await (
      await check(await fetch(`${DRIVE_API}/files?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name,modifiedTime)&spaces=drive${page}`, { headers: auth() }), '파일 목록')
    ).json()) as { files: DriveFile[]; nextPageToken?: string }
    files.push(...body.files)
    pageToken = body.nextPageToken
  } while (pageToken !== undefined)
  return files
}

async function download(fileId: string): Promise<Response> {
  return check(await fetch(`${DRIVE_API}/files/${fileId}?alt=media`, { headers: auth(), cache: 'no-store' }), '받기')
}

async function upload(name: string, content: Blob, existingId?: string): Promise<void> {
  const type = content.type || 'application/octet-stream'
  if (existingId !== undefined) {
    await check(await fetch(`${DRIVE_UPLOAD}/files/${existingId}?uploadType=media`, { method: 'PATCH', headers: auth({ 'Content-Type': type }), body: content }), '올리기')
    return
  }
  const form = new FormData()
  form.append('metadata', new Blob([JSON.stringify({ name, parents: [await findOrCreateFolder()] })], { type: 'application/json' }))
  form.append('file', content)
  await check(await fetch(`${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id`, { method: 'POST', headers: auth(), body: form }), '올리기')
}

async function deleteFile(fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_API}/files/${fileId}`, { method: 'DELETE', headers: auth() })
  if (res.status !== 404) await check(res, '지우기')
}

async function fileVersion(fileId: string): Promise<string> {
  const body = (await (await check(await fetch(`${DRIVE_API}/files/${fileId}?fields=version`, { headers: auth(), cache: 'no-store' }), '파일 정보')).json()) as {
    version: string
  }
  return body.version
}

async function createInShareFolder(name: string, text: string): Promise<string> {
  const form = new FormData()
  form.append('metadata', new Blob([JSON.stringify({ name, parents: [await findOrCreateFolder(SHARE_FOLDER_NAME)] })], { type: 'application/json' }))
  form.append('file', new Blob([text], { type: 'application/json' }))
  const res = await check(await fetch(`${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id`, { method: 'POST', headers: auth(), body: form }), '공유 파일 만들기')
  return ((await res.json()) as { id: string }).id
}

/** 공유 여행 파일 하나를 읽고 쓴다. 남이 만든 파일도 Picker 로 한 번 골랐으면 drive.file 범위로 다룰 수 있다 */
export const googleShareDrive: ShareDrive = {
  async read(fileId) {
    // 버전을 먼저 본다. 그 뒤 내용이 바뀌었으면 쓰기 전 version() 검사에서 걸러진다
    const version = await fileVersion(fileId)
    return { text: await (await download(fileId)).text(), version }
  },
  version: fileVersion,
  async write(fileId, text) {
    await check(
      await fetch(`${DRIVE_UPLOAD}/files/${fileId}?uploadType=media`, { method: 'PATCH', headers: auth({ 'Content-Type': 'application/json' }), body: text }),
      '공유 파일 쓰기',
    )
  },
  create: createInShareFolder,
}

/**
 * CSV 를 드라이브 'TripCount 내보내기' 폴더에 구글 시트로 만들고 시트 주소를 돌려준다. 누를 때마다 새 시트다.
 * 드라이브가 올린 CSV 를 시트로 바꾼다(가져오기). BOM 은 넣지 않는다 — 시트는 UTF-8 로 읽는다 (D-60)
 */
export async function createSheetFromCsv(name: string, csv: string): Promise<string> {
  const form = new FormData()
  const metadata = { name, mimeType: 'application/vnd.google-apps.spreadsheet', parents: [await findOrCreateFolder(EXPORT_FOLDER_NAME)] }
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }))
  form.append('file', new Blob([csv], { type: 'text/csv' }))
  const res = await check(await fetch(`${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id,webViewLink`, { method: 'POST', headers: auth(), body: form }), '시트 만들기')
  const body = (await res.json()) as { id: string; webViewLink?: string }
  return body.webViewLink ?? `https://docs.google.com/spreadsheets/d/${body.id}/edit`
}

/**
 * 동행자를 공유 파일의 편집자로 넣는다. 드라이브가 동행자에게 알림 메일을 보내고, 메일에 앱에서 여는 링크를 적는다.
 * 구글 계정이 없는 주소면 드라이브가 거절한다
 */
export async function inviteToSharedFile(fileId: string, email: string, joinUrl: string): Promise<void> {
  const params = new URLSearchParams({
    sendNotificationEmail: 'true',
    emailMessage: `TripCount 여행 가계부를 같이 써요. 이 링크를 휴대폰에서 열고 '공유받은 여행 열기'를 눌러 주세요. ${joinUrl}`,
  })
  const res = await fetch(`${DRIVE_API}/files/${fileId}/permissions?${params}`, {
    method: 'POST',
    headers: auth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ type: 'user', role: 'writer', emailAddress: email }),
  })
  if (res.status === 400) throw new Error('초대하지 못했어요. 구글 계정 주소인지 확인해 주세요')
  await check(res, '초대')
}

/** 공유 사진 폴더에 사진을 올린다. 드라이브에서 여는 주소(webViewLink)도 받는다 (D-61) */
async function uploadSharedPhoto(name: string, image: Blob): Promise<{ fileId: string; url: string }> {
  const form = new FormData()
  form.append('metadata', new Blob([JSON.stringify({ name, parents: [await findOrCreateFolder(PHOTO_FOLDER_NAME)] })], { type: 'application/json' }))
  form.append('file', image)
  const res = await check(await fetch(`${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id,webViewLink`, { method: 'POST', headers: auth(), body: form }), '사진 올리기')
  const body = (await res.json()) as { id: string; webViewLink?: string }
  return { fileId: body.id, url: body.webViewLink ?? `https://drive.google.com/file/d/${body.id}/view` }
}

/** 보기 권한. 사진마다 메일이 가지 않게 알림을 끈다 */
async function grantReader(fileId: string, email: string): Promise<void> {
  const res = await fetch(`${DRIVE_API}/files/${fileId}/permissions?sendNotificationEmail=false`, {
    method: 'POST',
    headers: auth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ type: 'user', role: 'reader', emailAddress: email }),
  })
  await check(res, '사진 보기 권한 주기')
}

/** 공유 여행 파일에 권한이 있는 사용자 메일에서 내 메일을 뺀다 */
async function companionEmails(shareFileId: string): Promise<string[]> {
  const about = (await (await check(await fetch(`${DRIVE_API}/about?fields=user(emailAddress)`, { headers: auth() }), '계정 정보')).json()) as {
    user?: { emailAddress?: string }
  }
  const me = about.user?.emailAddress?.toLowerCase()
  const body = (await (
    await check(await fetch(`${DRIVE_API}/files/${shareFileId}/permissions?fields=permissions(type,emailAddress)`, { headers: auth() }), '공유 권한 목록')
  ).json()) as { permissions?: { type: string; emailAddress?: string }[] }
  const emails = new Set<string>()
  for (const p of body.permissions ?? []) {
    const email = p.emailAddress?.toLowerCase()
    if (p.type === 'user' && email !== undefined && email !== me) emails.add(email)
  }
  return [...emails]
}

export const googlePhotoDrive: PhotoDrive = {
  upload: uploadSharedPhoto,
  deleteFile,
  grantReader,
  companionEmails,
}

interface PickerDoc {
  id: string
}
interface PickerData {
  action: string
  docs?: PickerDoc[]
}
interface PickerApi {
  Action: { PICKED: string; CANCEL: string }
  ViewId: { DOCS: string }
  DocsView: new (viewId: string) => {
    setMimeTypes(types: string): unknown
    setQuery(q: string): unknown
    setFileIds(ids: string): unknown
    setOwnedByMe(me: boolean): unknown
  }
  PickerBuilder: new () => {
    addView(view: unknown): PickerBuilderChain
  }
}
type PickerBuilderChain = {
  addView(view: unknown): PickerBuilderChain
  setOAuthToken(t: string): PickerBuilderChain
  setDeveloperKey(k: string): PickerBuilderChain
  setAppId(id: string): PickerBuilderChain
  setTitle(t: string): PickerBuilderChain
  setCallback(cb: (d: PickerData) => void): PickerBuilderChain
  build(): { setVisible(v: boolean): void }
}

declare global {
  interface Window {
    gapi?: { load(name: string, cb: () => void): void }
  }
}

let pickerLoaded: Promise<PickerApi> | null = null

/** Picker 스크립트를 받는다. 설정·여행 목록에서 공유받기 버튼이 보일 때 미리 부른다 */
export function preloadPicker(): Promise<PickerApi> {
  pickerLoaded ??= new Promise<PickerApi>((resolve, reject) => {
    const fail = (): void => {
      pickerLoaded = null
      reject(new Error('구글 파일 고르기 창을 받지 못했어요. 인터넷 연결을 확인해 주세요'))
    }
    const ready = (): void => window.gapi!.load('picker', () => resolve((window.google as unknown as { picker: PickerApi }).picker))
    if (window.gapi) {
      ready()
      return
    }
    const script = document.createElement('script')
    script.src = GAPI_SRC
    script.async = true
    script.onload = ready
    script.onerror = fail
    document.head.appendChild(script)
  })
  return pickerLoaded
}

/**
 * 공유받은 여행 파일을 구글 Picker 로 고른다. 고른 파일은 이 앱이 drive.file 범위로 읽고 쓸 수 있게 된다.
 * fileId 를 주면 그 파일만 보인다(초대 링크로 들어왔을 때). 닫으면 null. connect() 가 먼저여야 한다
 */
export async function pickSharedFile(fileId?: string): Promise<string | null> {
  if (CLIENT_ID === null || API_KEY === null) throw new Error('이 빌드에서는 공유받은 여행을 열 수 없어요')
  if (!isConnected()) throw new Error('구글 연결이 끊겼어요. 다시 연결해 주세요')
  const picker = await preloadPicker()
  const view = new picker.DocsView(picker.ViewId.DOCS)
  if (fileId !== undefined) view.setFileIds(fileId)
  else {
    view.setMimeTypes('application/json')
    view.setOwnedByMe(false)
    view.setQuery('TripCount 공유')
  }
  return new Promise<string | null>((resolve) => {
    new picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(accessToken!)
      .setDeveloperKey(API_KEY)
      .setAppId(projectNumberOf(CLIENT_ID))
      .setTitle('공유받은 여행 파일 고르기')
      .setCallback((data) => {
        if (data.action === picker.Action.PICKED) resolve(data.docs?.[0]?.id ?? null)
        else if (data.action === picker.Action.CANCEL) resolve(null)
      })
      .build()
      .setVisible(true)
  })
}

export const googleDrive: BackupDrive = {
  listFiles,
  downloadText: async (id) => (await download(id)).text(),
  downloadBlob: async (id) => (await download(id)).blob(),
  upload,
  deleteFile,
}
