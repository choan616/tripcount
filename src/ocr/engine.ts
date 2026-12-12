// Tesseract 실행 — 언어 묶음마다 워커 하나를 띄워 두고 인식을 한 번에 하나씩 차례로 돌린다. 영수증 전체 읽기와 영역 다시 읽기(F-24)
import { createWorker, PSM, type Worker } from 'tesseract.js'
import { preprocess } from './preprocess.ts'

/** 영역 좌표. 원본 사진 기준 0~1 비율이라 화면 크기와 상관없다 */
export interface Region {
  x: number
  y: number
  width: number
  height: number
}

export interface OcrResult {
  text: string
  /** 0~100. Tesseract 문서 전체 평균 */
  confidence: number
  elapsedMs: number
}

/** 금액만 읽을 때 남길 글자 (D-27) */
const AMOUNT_WHITELIST = '0123456789.,¥$€£₩'

const workers = new Map<string, Promise<Worker>>()

function workerFor(langs: string): Promise<Worker> {
  let worker = workers.get(langs)
  if (worker === undefined) {
    const base = import.meta.env.BASE_URL
    // OEM 1 = LSTM 만. cacheMethod none — 언어 데이터를 IndexedDB 에 쓰지 않는다(백업 대상 DB 에 섞이지 않게).
    // 언어 데이터 캐시는 SW 런타임 캐시가 맡는다 (D-10·D-30).
    // workerBlobURL false — blob 워커는 SW 가 가로채지 못할 수 있어 같은 출처 주소로 띄운다
    worker = createWorker(langs, 1, {
      workerPath: `${base}ocr/worker.min.js`,
      corePath: `${base}ocr/`,
      workerBlobURL: false,
      cacheMethod: 'none',
      logger: () => {},
    })
    worker.catch(() => workers.delete(langs))
    workers.set(langs, worker)
  }
  return worker
}

// 워커는 작업 하나에 파라미터를 바꿔 끼우므로 인식이 겹치면 안 된다
let queue: Promise<unknown> = Promise.resolve()
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job)
  queue = run.catch(() => undefined)
  return run
}

/** EXIF 회전을 반영해 연다. iOS 사진은 회전 정보만 달고 픽셀은 누운 채다 */
export async function decodeImage(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: 'from-image' })
}

/** 영수증 한 장을 읽는다. 기본값은 흑백 + 대비, PSM 6, 긴 변 1600px (D-26) */
export function recognizeReceipt(file: Blob, langs: string): Promise<OcrResult> {
  return serial(async () => {
    const started = performance.now()
    const bitmap = await decodeImage(file)
    try {
      const { canvas } = preprocess(bitmap, { gray: true, contrast: true })
      const worker = await workerFor(langs)
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, tessedit_char_whitelist: '' })
      const { data } = await worker.recognize(canvas)
      return { text: data.text, confidence: data.confidence, elapsedMs: performance.now() - started }
    } finally {
      bitmap.close()
    }
  })
}

/**
 * 사용자가 끈 영역만 원본 해상도에서 잘라 키워 읽는다(F-24). 한 줄이라 PSM 7.
 * 금액은 eng 모델 + 문자 제한(D-27), 날짜·가게명은 로캘 모델로 제한 없이
 */
export function recognizeRegion(file: Blob, region: Region, kind: 'amount' | 'text', langs: string): Promise<OcrResult> {
  return serial(async () => {
    const started = performance.now()
    const bitmap = await decodeImage(file)
    try {
      const canvas = cropScaled(bitmap, region)
      const { canvas: prepared } = preprocess(canvas, { gray: true, contrast: true, maxSide: 4000 })
      const worker = await workerFor(kind === 'amount' ? 'eng' : langs)
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_LINE,
        tessedit_char_whitelist: kind === 'amount' ? AMOUNT_WHITELIST : '',
      })
      const { data } = await worker.recognize(prepared)
      return { text: data.text.trim(), confidence: data.confidence, elapsedMs: performance.now() - started }
    } finally {
      bitmap.close()
    }
  })
}

/** 글자 높이가 Tesseract 가 잘 읽는 크기(줄 높이 100px 안팎)가 되게 키운다. 줄이지는 않는다 */
function cropScaled(bitmap: ImageBitmap, region: Region): HTMLCanvasElement {
  const sx = Math.max(0, Math.round(region.x * bitmap.width))
  const sy = Math.max(0, Math.round(region.y * bitmap.height))
  const sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(region.width * bitmap.width)))
  const sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(region.height * bitmap.height)))
  const scale = Math.min(4, Math.max(1, 100 / sh))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(sw * scale)
  canvas.height = Math.round(sh * scale)
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('캔버스를 만들 수 없습니다')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** 저장용으로 줄인다. 긴 변 2000px, JPEG 0.8 — 원본(수 MB)을 IndexedDB 에 그대로 쌓지 않는다 */
export async function compressForStorage(file: Blob, maxSide = 2000): Promise<Blob> {
  const bitmap = await decodeImage(file)
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')
    if (ctx === null) throw new Error('캔버스를 만들 수 없습니다')
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob === null ? reject(new Error('사진을 줄이지 못했습니다')) : resolve(blob)), 'image/jpeg', 0.8)
    })
  } finally {
    bitmap.close()
  }
}
