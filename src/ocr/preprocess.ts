// 영수증 OCR 전처리 — 축소·흑백·대비·Otsu 이진화·기울기 보정. bench(단계 0)와 앱이 같이 쓴다

/** ImageData 와 구조가 같다. node 에서 테스트하려고 구조 타입으로 받는다 */
export interface GrayImage {
  data: Uint8ClampedArray
  width: number
  height: number
}

export interface PreprocessOptions {
  /** 흑백 변환. deskew·otsu 를 켜면 자동으로 켜진다 */
  gray?: boolean
  /** 명암 늘리기(2~98 백분위) */
  contrast?: boolean
  /** 기울기 보정 */
  deskew?: boolean
  /** Otsu 이진화 */
  otsu?: boolean
  /** 긴 변 상한(px). 키우지는 않는다 */
  maxSide?: number
}

export interface PreprocessResult {
  canvas: HTMLCanvasElement
  /** 되돌리려고 돌린 각도(도). deskew 를 끄면 0 */
  deskewDeg: number
  /** Otsu 임계값(0~255). otsu 를 끄면 null */
  threshold: number | null
  elapsedMs: number
}

/** 감열지 영수증은 긴 변 1600px 이면 글자가 충분히 크다. 그 위는 OCR 시간만 늘어난다 */
const DEFAULT_MAX_SIDE = 1600
/** 기울기 탐색 범위(도)와 간격. 손으로 놓고 찍은 영수증은 대개 이 안에 든다 */
const SKEW_RANGE_DEG = 8
const SKEW_STEP_DEG = 0.5
/** 기울기 추정용 표본 격자의 긴 변. 원본 그대로 훑으면 각도마다 수백만 번을 센다 */
const SKEW_SAMPLE_SIDE = 400

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  // willReadFrequently — getImageData 를 여러 번 부른다
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (ctx === null) throw new Error('2d 컨텍스트를 얻지 못했다')
  return ctx
}

function blank(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function sizeOf(source: ImageBitmap | HTMLImageElement | HTMLCanvasElement): [number, number] {
  return source instanceof HTMLImageElement
    ? [source.naturalWidth, source.naturalHeight]
    : [source.width, source.height]
}

/** 긴 변을 maxSide 에 맞춰 줄인다. 없는 정보를 만들어 봐야 소용없으니 키우지는 않는다 */
function drawScaled(
  source: ImageBitmap | HTMLImageElement | HTMLCanvasElement,
  maxSide: number,
): HTMLCanvasElement {
  const [w, h] = sizeOf(source)
  const ratio = Math.min(1, maxSide / Math.max(w, h))
  const canvas = blank(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)))
  const ctx = context(canvas)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** 세 채널을 휘도 하나로 모은다. 이후 단계는 R 채널만 읽는다 */
export function grayscale(image: GrayImage): void {
  const px = image.data
  for (let i = 0; i < px.length; i += 4) {
    const v = ((px[i] ?? 0) * 299 + (px[i + 1] ?? 0) * 587 + (px[i + 2] ?? 0) * 114) / 1000
    px[i] = v
    px[i + 1] = v
    px[i + 2] = v
  }
}

/** 흑백 이미지의 R 채널 히스토그램 */
function histogram(image: GrayImage): Int32Array {
  const hist = new Int32Array(256)
  const px = image.data
  for (let i = 0; i < px.length; i += 4) {
    const v = px[i] ?? 0
    hist[v] = (hist[v] ?? 0) + 1
  }
  return hist
}

/**
 * 아래·위 백분위를 0·255 로 늘린다. 감열지의 옅은 글자를 살리려는 것이다.
 * 극단값 몇 픽셀에 끌려가지 않게 최소·최대가 아니라 백분위를 쓴다.
 */
export function stretchContrast(image: GrayImage, lowPct = 0.02, highPct = 0.98): void {
  const hist = histogram(image)
  const total = image.data.length / 4
  let acc = 0
  let lo = 0
  let hi = 255
  for (let v = 0; v < 256; v++) {
    acc += hist[v] ?? 0
    if (acc >= total * lowPct) {
      lo = v
      break
    }
  }
  acc = 0
  for (let v = 0; v < 256; v++) {
    acc += hist[v] ?? 0
    if (acc >= total * highPct) {
      hi = v
      break
    }
  }
  if (hi <= lo) return

  const scale = 255 / (hi - lo)
  const px = image.data
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.min(255, Math.max(0, ((px[i] ?? 0) - lo) * scale))
    px[i] = v
    px[i + 1] = v
    px[i + 2] = v
  }
}

/**
 * Otsu — 클래스 간 분산이 가장 큰 임계값을 고른다.
 * 돌려주는 값은 **어두운 쪽에 포함되는** 경계다(`값 <= threshold` 가 잉크).
 */
export function otsuThreshold(image: GrayImage): number {
  const hist = histogram(image)
  const total = image.data.length / 4
  let totalSum = 0
  for (let v = 0; v < 256; v++) totalSum += v * (hist[v] ?? 0)

  let weightBelow = 0
  let sumBelow = 0
  let best = 0
  let bestVariance = -1
  for (let t = 0; t < 256; t++) {
    weightBelow += hist[t] ?? 0
    if (weightBelow === 0) continue
    const weightAbove = total - weightBelow
    if (weightAbove === 0) break
    sumBelow += t * (hist[t] ?? 0)
    const meanBelow = sumBelow / weightBelow
    const meanAbove = (totalSum - sumBelow) / weightAbove
    const variance = weightBelow * weightAbove * (meanBelow - meanAbove) ** 2
    if (variance > bestVariance) {
      bestVariance = variance
      best = t
    }
  }
  return best
}

export function binarize(image: GrayImage, threshold: number): void {
  const px = image.data
  for (let i = 0; i < px.length; i += 4) {
    const v = (px[i] ?? 0) <= threshold ? 0 : 255
    px[i] = v
    px[i + 1] = v
    px[i + 2] = v
  }
}

/**
 * 기울기를 투영 프로필로 추정한다. 여러 각도로 기울여 보고 줄별 잉크 양의
 * 분산이 가장 큰 각도를 고른다 — 글줄이 수평에 놓이면 글자 줄과 빈 줄이 또렷해진다.
 *
 * 돌려주는 값은 기운 각도가 아니라 **되돌릴 각도**다. 글줄이 오른쪽으로 내려가게
 * 기울어 있으면 음수가 나오고, 그 값을 그대로 `ctx.rotate` 에 넣으면 수평이 된다.
 */
export function estimateDeskewDeg(image: GrayImage, threshold: number): number {
  const { width, height, data } = image
  const stride = Math.max(1, Math.round(Math.max(width, height) / SKEW_SAMPLE_SIDE))
  const sw = Math.ceil(width / stride)
  const sh = Math.ceil(height / stride)
  // 칸마다 한 점만 찍으면 획이 칸보다 가는 1600px 영수증에서 글줄이 띄엄띄엄 잡혀
  // 0.5° 이상 덜 돈다. 칸 안 잉크 비율(0~1)을 무게로 쓴다 — 박스 평균
  const ink = new Float32Array(sw * sh)
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / stride) * sw
    for (let x = 0; x < width; x++) {
      if ((data[(y * width + x) * 4] ?? 0) <= threshold) {
        const i = row + Math.floor(x / stride)
        ink[i] = (ink[i] ?? 0) + 1
      }
    }
  }
  for (let sy = 0; sy < sh; sy++) {
    const cellH = Math.min(stride, height - sy * stride)
    for (let sx = 0; sx < sw; sx++) {
      const cellW = Math.min(stride, width - sx * stride)
      const i = sy * sw + sx
      ink[i] = (ink[i] ?? 0) / (cellW * cellH)
    }
  }

  const steps = Math.round(SKEW_RANGE_DEG / SKEW_STEP_DEG)
  const rows = new Float64Array(sh)
  let best = 0
  let bestVariance = -1
  for (let k = -steps; k <= steps; k++) {
    const deg = k * SKEW_STEP_DEG
    const slope = Math.tan((deg * Math.PI) / 180)
    rows.fill(0)
    let inkCount = 0
    for (let sy = 0; sy < sh; sy++) {
      for (let sx = 0; sx < sw; sx++) {
        const weight = ink[sy * sw + sx] ?? 0
        if (weight === 0) continue
        inkCount += weight
        const yy = Math.round(sy + (sx - sw / 2) * slope)
        if (yy >= 0 && yy < sh) rows[yy] = (rows[yy] ?? 0) + weight
      }
    }
    if (inkCount === 0) return 0
    const mean = inkCount / sh
    let variance = 0
    for (let i = 0; i < sh; i++) variance += ((rows[i] ?? 0) - mean) ** 2
    if (variance > bestVariance) {
      bestVariance = variance
      best = deg
    }
  }
  return best
}

/** 캔버스를 deg 만큼 돌린다. 돌리면서 커진 모서리는 영수증 바탕색인 흰색으로 채운다 */
function rotate(source: HTMLCanvasElement, deg: number): HTMLCanvasElement {
  if (deg === 0) return source
  const rad = (deg * Math.PI) / 180
  const cos = Math.abs(Math.cos(rad))
  const sin = Math.abs(Math.sin(rad))
  const width = Math.ceil(source.width * cos + source.height * sin)
  const height = Math.ceil(source.width * sin + source.height * cos)
  const canvas = blank(width, height)
  const ctx = context(canvas)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.translate(width / 2, height / 2)
  ctx.rotate(rad)
  ctx.drawImage(source, -source.width / 2, -source.height / 2)
  return canvas
}

/**
 * 켠 단계를 gray → contrast → deskew → otsu 순으로 적용한다.
 * 순서를 고정한 이유는 이진화 뒤에 대비를 늘려 봐야 소용이 없고,
 * 기울기 추정은 흑백이라야 임계값을 잡을 수 있기 때문이다.
 */
export function preprocess(
  source: ImageBitmap | HTMLImageElement | HTMLCanvasElement,
  options: PreprocessOptions = {},
): PreprocessResult {
  const started = performance.now()
  let canvas = drawScaled(source, options.maxSide ?? DEFAULT_MAX_SIDE)
  let deskewDeg = 0
  let threshold: number | null = null

  const needsGray = options.gray === true || options.deskew === true || options.otsu === true
  if (needsGray || options.contrast === true) {
    const ctx = context(canvas)
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    grayscale(image)
    if (options.contrast === true) stretchContrast(image)
    ctx.putImageData(image, 0, 0)

    if (options.deskew === true) {
      deskewDeg = estimateDeskewDeg(image, otsuThreshold(image))
      canvas = rotate(canvas, deskewDeg)
    }

    if (options.otsu === true) {
      const after = context(canvas)
      const rotated = after.getImageData(0, 0, canvas.width, canvas.height)
      threshold = otsuThreshold(rotated)
      binarize(rotated, threshold)
      after.putImageData(rotated, 0, 0)
    }
  }

  return { canvas, deskewDeg, threshold, elapsedMs: performance.now() - started }
}
