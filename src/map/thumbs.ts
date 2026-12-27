// 찜한 장소 줄 앞 작은 지도 그림(D-144) — 숨은 MapLibre 지도 하나로 장소마다 한 장씩 차례로 그려 JPEG 로 담아 두고(localStorage), 다음부터는 담아 둔 그림을 바로 쓴다.
// 구글 사진은 저장이 안 되고 유료 키가 들어 버렸다. 이 그림은 OpenFreeMap 타일이라 출처(OpenStreetMap 등)를 목록 아래 적는다
import type { Map as MlMap } from 'maplibre-gl'

/** 그림 상자(CSS px). 목록에는 절반 크기로 보여 레티나에서도 또렷하다 */
export const THUMB_PX = 112
/** 동네 골목이 보일 만큼 — 하루 지도의 한 점 보기(15)보다 조금 넓게 */
export const THUMB_ZOOM = 14.5
/** v2: 지도 스타일을 bright 로 바꿔(D-149) liberty 로 그린 v1 그림은 다시 그린다 */
const KEY_PREFIX = 'tripcount.placeThumb.v2:'
const OLD_KEY_PREFIXES = ['tripcount.placeThumb.v1:']
/** 한 장 그리는 데 이만큼 넘으면(오프라인·타일 못 받음) 이번엔 건너뛰고 담지 않는다 */
const RENDER_TIMEOUT_MS = 15_000

/** 같은 곳(약 1m)은 같은 그림을 쓴다 */
export function thumbKey(lat: number, lng: number): string {
  return `${KEY_PREFIX}${lat.toFixed(5)},${lng.toFixed(5)}`
}

export function cachedThumb(lat: number, lng: number): string | null {
  try {
    return localStorage.getItem(thumbKey(lat, lng))
  } catch {
    return null
  }
}

function storeThumb(lat: number, lng: number, url: string): void {
  try {
    localStorage.setItem(thumbKey(lat, lng), url)
  } catch {
    // 저장 공간이 차면 담지 않고 이번 화면에서만 쓴다
  }
}

/** 예전 스타일로 그려 둔 그림을 지워 저장 공간을 비운다 */
export function dropOldThumbs(): void {
  try {
    const old: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k !== null && OLD_KEY_PREFIXES.some((p) => k.startsWith(p))) old.push(k)
    }
    for (const k of old) localStorage.removeItem(k)
  } catch {
    // 저장소를 못 쓰면 지울 것도 없다
  }
}

export interface MapPainting {
  canvas: HTMLCanvasElement
  /** 받지 못한 타일·글꼴이 있으면 false — 이번엔 보여도 기기에 담지 않고 다음에 다시 그린다 */
  complete: boolean
}

/** 화면 밖에 숨긴 지도 하나로 한 곳씩 그려 준다. 앞 그림을 다 쓴 뒤에 다음 곳을 부른다(캔버스를 함께 쓴다) */
export function mapPainter({ width, height, zoom, pixelRatio }: { width: number; height: number; zoom: number; pixelRatio: number }): (lat: number, lng: number) => Promise<MapPainting> {
  let mapPromise: Promise<MlMap> | null = null
  const hiddenMap = (): Promise<MlMap> => {
    mapPromise ??= import('./MapView.tsx')
      .then(async ({ loadMapLib, MAP_STYLE }) => {
        const lib = await loadMapLib()
        const box = document.createElement('div')
        box.setAttribute('aria-hidden', 'true')
        box.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;pointer-events:none`
        document.body.appendChild(box)
        const map = new lib.Map({
          container: box,
          style: MAP_STYLE,
          center: [0, 0],
          zoom,
          interactive: false,
          attributionControl: false,
          pixelRatio,
          fadeDuration: 0,
          // 그린 뒤 캔버스를 읽으려면 그림을 지우지 않게 둔다
          canvasContextAttributes: { preserveDrawingBuffer: true },
        })
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => {
            map.remove()
            box.remove()
            reject(new Error('지도 시간 초과'))
          }, RENDER_TIMEOUT_MS)
          map.once('load', () => {
            window.clearTimeout(timer)
            resolve()
          })
        })
        return map
      })
      .catch((e: unknown) => {
        mapPromise = null // 오프라인이었으면 다음에 다시 만든다
        throw e
      })
    return mapPromise
  }
  return async (lat, lng) => {
    const map = await hiddenMap()
    return new Promise((resolve, reject) => {
      let complete = true
      const onError = (): void => {
        complete = false
      }
      const onIdle = (): void => {
        window.clearTimeout(timer)
        map.off('error', onError)
        resolve({ canvas: map.getCanvas(), complete })
      }
      const timer = window.setTimeout(() => {
        map.off('error', onError)
        map.off('idle', onIdle)
        reject(new Error('타일 시간 초과'))
      }, RENDER_TIMEOUT_MS)
      map.on('error', onError)
      map.once('idle', onIdle)
      map.jumpTo({ center: [lng, lat], zoom })
      map.triggerRepaint()
    })
  }
}

const paintThumb = mapPainter({ width: THUMB_PX, height: THUMB_PX, zoom: THUMB_ZOOM, pixelRatio: 1 })
let queue: Promise<unknown> = Promise.resolve()

/** 담아 둔 그림이 없으면 차례를 기다려 그린다. 그리지 못하면 null — 화면은 빈 상자를 그대로 둔다 */
export function requestThumb(lat: number, lng: number): Promise<string | null> {
  const hit = cachedThumb(lat, lng)
  if (hit !== null) return Promise.resolve(hit)
  const job = queue.then(async () => {
    const again = cachedThumb(lat, lng)
    if (again !== null) return again
    dropOldThumbs()
    const { canvas, complete } = await paintThumb(lat, lng)
    const url = canvas.toDataURL('image/jpeg', 0.82)
    if (complete) storeThumb(lat, lng, url)
    return url
  })
  queue = job.catch(() => undefined)
  return job.catch(() => null)
}
