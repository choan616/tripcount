// 가로 일정 카드의 큰 지도 그림(D-153) — 숨은 지도로 장소마다 한 장 그려 Cache Storage 에 담아 두고, 비행기 모드에서도 담아 둔 그림을 보인다.
// 찜한 장소 작은 지도(thumbs.ts)는 localStorage 에 담지만 이 그림은 커서(한 장 수십 KB) 따로 둔다
import { mapPainter } from './thumbs.ts'

/** 카드 지도 칸을 덮는 정사각 그림(CSS px) */
const SIZE_PX = 400
/** 역·큰길과 이어지는 게 보일 만큼 */
const ZOOM = 15
const CACHE = 'tripcount-card-maps-v1'

/** 같은 곳(약 1m)은 같은 그림을 쓴다. Cache Storage 는 주소를 열쇠로 써서 주소 모양으로 만든다 */
export function cardMapKey(lat: number, lng: number): string {
  return `/card-map/${lat.toFixed(5)},${lng.toFixed(5)}`
}

/** 이번 실행에서 이미 꺼낸 그림 주소. 카드를 오갈 때 깜빡이지 않게 바로 쓴다 */
const ready = new Map<string, string>()
const waiting: { key: string; lat: number; lng: number; done: (url: string | null) => void }[] = []
const jobs = new Map<string, Promise<string | null>>()
let working = false
const paint = mapPainter({ width: SIZE_PX, height: SIZE_PX, zoom: ZOOM, pixelRatio: 2 })

export function readyCardMap(lat: number, lng: number): string | null {
  return ready.get(cardMapKey(lat, lng)) ?? null
}

async function draw(key: string, lat: number, lng: number): Promise<string> {
  // 사생활 보호 모드처럼 Cache Storage 를 못 쓰면 담지 않고 이번 화면에서만 쓴다
  const cache = await caches.open(CACHE).catch(() => null)
  const hit = await cache?.match(key)
  if (hit !== undefined) return URL.createObjectURL(await hit.blob())
  const { canvas, complete } = await paint(lat, lng)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (blob === null) throw new Error('지도 그림 실패')
  if (complete) await cache?.put(key, new Response(blob)).catch(() => undefined)
  return URL.createObjectURL(blob)
}

async function work(): Promise<void> {
  if (working) return
  working = true
  for (let job = waiting.shift(); job !== undefined; job = waiting.shift()) {
    const url = await draw(job.key, job.lat, job.lng).catch(() => null)
    if (url !== null) ready.set(job.key, url)
    jobs.delete(job.key)
    job.done(url)
  }
  working = false
}

/** 그림을 꺼내거나 그린다. urgent(보고 있는 카드)는 줄 맨 앞에 세운다. 그리지 못하면 null */
export function requestCardMap(lat: number, lng: number, urgent: boolean): Promise<string | null> {
  const key = cardMapKey(lat, lng)
  const hit = ready.get(key)
  if (hit !== undefined) return Promise.resolve(hit)
  const at = waiting.findIndex((w) => w.key === key)
  if (urgent && at > 0) waiting.unshift(...waiting.splice(at, 1))
  const running = jobs.get(key)
  if (running !== undefined) return running
  const job = new Promise<string | null>((done) => {
    const entry = { key, lat, lng, done }
    if (urgent) waiting.unshift(entry)
    else waiting.push(entry)
  })
  jobs.set(key, job)
  void work()
  return job
}
