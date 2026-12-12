// 구글 로그인(GIS 토큰)과 드라이브 REST 호출 — 백업 폴더 하나의 파일만 읽고 쓴다 (yomenai googleDrive.ts 이식)
//
// gapi 클라이언트는 안 쓴다. GIS 로 얻은 토큰으로 Drive REST 를 fetch 로 부른다.
// 범위는 drive.file — 이 앱(같은 OAuth 클라이언트)이 만든 파일만 보이고 건드린다 (D-42).
// 클라이언트 ID 는 빌드 환경 변수에서만 읽는다. 시크릿은 쓰지 않는다 (D-45).

/** URL 형태(`https://…/`)로 잘못 넣어도 맨몸 client_id 로 고친다. yomenai 에서 invalid_client 로 한 번 겪었다 */
export function normalizeClientId(raw: string | undefined): string | null {
  return raw?.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '') || null
}

const CLIENT_ID = normalizeClientId(import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const FOLDER_NAME = 'TripCount 백업'
const GIS_SRC = 'https://accounts.google.com/gsi/client'
const DRIVE_API = 'https://www.googleapis.com/drive/v3'
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3'

/** 이 빌드에 구글 클라이언트 ID 가 들어 있나. 없으면 설정에서 연결 버튼을 막는다 */
export function hasGoogleClientId(): boolean {
  return CLIENT_ID !== null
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
let folderId: string | null = null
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
  folderId = null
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

async function findOrCreateFolder(): Promise<string> {
  if (folderId !== null) return folderId
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)
  const found = (await (await check(await fetch(`${DRIVE_API}/files?q=${q}&fields=files(id)&spaces=drive`, { headers: auth() }), '폴더 찾기')).json()) as {
    files: { id: string }[]
  }
  if (found.files[0] !== undefined) return (folderId = found.files[0].id)
  const created = (await (
    await check(
      await fetch(`${DRIVE_API}/files?fields=id`, {
        method: 'POST',
        headers: auth({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
      }),
      '폴더 만들기',
    )
  ).json()) as { id: string }
  return (folderId = created.id)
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

export const googleDrive: BackupDrive = {
  listFiles,
  downloadText: async (id) => (await download(id)).text(),
  downloadBlob: async (id) => (await download(id)).blob(),
  upload,
  deleteFile,
}
