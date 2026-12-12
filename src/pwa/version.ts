// 배포된 version.json 의 빌드 번호를 받아, 지금 돌고 있는 코드보다 새 버전이 나왔는지 판단한다

declare const __BUILD_ID__: string

// 지금 화면에 떠 있는 코드의 빌드 번호 (vite.config.ts 의 define)
export const CURRENT_BUILD: string = __BUILD_ID__

type FetchLike = (url: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'json'>>

// 실패(오프라인, 404, 깨진 JSON)는 모두 undefined — 모르면 안내하지 않는다
export async function fetchDeployedBuild(baseUrl: string, fetchFn: FetchLike = fetch, now: number = Date.now()): Promise<string | undefined> {
  try {
    // 주소에 시각을 붙여 CDN 과 브라우저 캐시를 피한다
    const res = await fetchFn(`${baseUrl}version.json?t=${now}`, { cache: 'no-store' })
    if (!res.ok) return undefined
    const body: unknown = await res.json()
    if (typeof body !== 'object' || body === null) return undefined
    const build = (body as { build?: unknown }).build
    return typeof build === 'string' && build !== '' ? build : undefined
  } catch {
    return undefined
  }
}

// 약속이 끝나지 않아도 ms 뒤에는 넘어간다. 아이폰에서 SW 갱신 약속이 끝나지 않아
// [새로고침]이 '받는 중'에서 멈춘 적이 있다
export function withTimeout(promise: Promise<unknown>, ms: number, timer: (fn: () => void, ms: number) => unknown = setTimeout): Promise<void> {
  return new Promise((done) => {
    timer(done, ms)
    promise.then(() => done(), () => done())
  })
}

export function isOutdated(current: string, deployed: string | undefined): boolean {
  return deployed !== undefined && deployed !== current
}
