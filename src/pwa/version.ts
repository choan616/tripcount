// 배포된 version.json 의 빌드 번호·시각을 받아, 지금 돌고 있는 코드보다 새 버전이 나왔는지 판단한다

declare const __BUILD_ID__: string
declare const __BUILD_TIME__: string

export interface BuildInfo {
  build: string
  // ISO 시각. 첫 version.json(afa0086)에는 없다
  time?: string
}

// 지금 화면에 떠 있는 코드의 빌드 (vite.config.ts 의 define)
export const CURRENT: Required<BuildInfo> = { build: __BUILD_ID__, time: __BUILD_TIME__ }

type FetchLike = (url: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'json'>>

// 실패(오프라인, 404, 깨진 JSON)는 모두 undefined — 모르면 안내하지 않는다
export async function fetchDeployedBuild(baseUrl: string, fetchFn: FetchLike = fetch, now: number = Date.now()): Promise<BuildInfo | undefined> {
  try {
    // 주소에 시각을 붙여 CDN 과 브라우저 캐시를 피한다
    const res = await fetchFn(`${baseUrl}version.json?t=${now}`, { cache: 'no-store' })
    if (!res.ok) return undefined
    const body: unknown = await res.json()
    if (typeof body !== 'object' || body === null) return undefined
    const { build, time } = body as { build?: unknown; time?: unknown }
    if (typeof build !== 'string' || build === '') return undefined
    return typeof time === 'string' ? { build, time } : { build }
  } catch {
    return undefined
  }
}

// 번호가 다르고, 받은 쪽이 이 코드보다 늦게 빌드됐을 때만 새 버전
export function isOutdated(current: Required<BuildInfo>, deployed: BuildInfo | undefined): boolean {
  if (deployed === undefined || deployed.build === current.build) return false
  return deployed.time !== undefined && deployed.time > current.time
}

// 약속이 끝나지 않아도 ms 뒤에는 넘어간다. 아이폰에서 SW 갱신 약속이 끝나지 않아
// [새로고침]이 '받는 중'에서 멈춘 적이 있다
export function withTimeout(promise: Promise<unknown>, ms: number, timer: (fn: () => void, ms: number) => unknown = setTimeout): Promise<void> {
  return new Promise((done) => {
    timer(done, ms)
    promise.then(() => done(), () => done())
  })
}

// 설정 화면에 보여 줄 짧은 버전 표기: 커밋 앞 7자리
export function shortBuild(build: string): string {
  return /^[0-9a-f]{12}$/.test(build) ? build.slice(0, 7) : build
}
