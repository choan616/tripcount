// 단계 0 OCR 측정 하네스 — 영수증 사진에 전처리 조합과 페이지 분할 모드를 바꿔 걸고,
// 정답(truth.csv)의 합계·날짜·가게명이 OCR 텍스트에 읽혔는지 센다. 측정 대상은 앱이 쓰는
// src/ocr/preprocess.ts 그대로다. 채점은 score.ts, 파서 정확도는 단계 4에서 따로 잰다
import { createWorker, PSM } from 'tesseract.js'
import { preprocess, type PreprocessOptions } from '../src/ocr/preprocess.ts'
import { readTruth, score, type Truth } from './score.ts'

interface Variant {
  id: string
  pre: PreprocessOptions
  psm: PSM
  params?: Record<string, string>
}

interface Run {
  imageId: string
  variantId: string
  text: string
  confidence: number
  ocrMs: number
  preMs: number
  deskewDeg: number
  totalHit: boolean
  dateHit: boolean
  merchantHit: boolean
}

/** 전처리 조합. gray 를 끄고 otsu·deskew 만 켜도 preprocess 가 흑백을 먼저 적용한다 */
const PRE: Array<[string, PreprocessOptions]> = [
  ['raw', {}],
  ['gray+contrast', { gray: true, contrast: true }],
  ['otsu', { gray: true, contrast: true, otsu: true }],
  ['deskew+otsu', { gray: true, contrast: true, deskew: true, otsu: true }],
]

/** 4 = 크기가 다른 글자가 섞인 한 열, 6 = 한 블록. PRD 단계 0 에서 비교하기로 한 둘이다 */
const PSMS = [PSM.SINGLE_COLUMN, PSM.SINGLE_BLOCK]

const VARIANTS: Variant[] = [
  ...PSMS.flatMap((psm) => PRE.map(([id, pre]): Variant => ({ id: `${id} · psm${psm}`, pre, psm }))),
  // 영역 지정 재인식 조건 확인 — 문자 제한이 LSTM 엔진에서 듣는지 본다.
  // 들으면 결과 텍스트에 허용 문자만 남는다 (PRD '영역 지정 재인식')
  {
    id: `whitelist · psm${PSM.SINGLE_LINE}`,
    pre: { gray: true, contrast: true, otsu: true },
    psm: PSM.SINGLE_LINE,
    params: { tessedit_char_whitelist: '0123456789,.-¥₩$원円' },
  },
]

/** 파일명 앞 두 글자로 로캘을 고른다 (kr-…, jp-…, en-…) */
const LANGS: Record<string, string> = { kr: 'kor+eng', jp: 'jpn+eng', en: 'eng' }

const images = import.meta.glob('./receipts/*.{jpg,jpeg,png,webp}', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>

// truth.csv 는 .gitignore 대상이라 없을 수 있다. glob 은 없으면 빈 객체를 준다
const truthFiles = import.meta.glob('./truth.csv', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const truthText = (): string | undefined => Object.values(truthFiles)[0]

const el = (id: string): HTMLElement => {
  const node = document.getElementById(id)
  if (node === null) throw new Error(`#${id} 가 없다`)
  return node
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`이미지를 못 읽었다: ${url}`))
    img.src = url
  })
}

const cell = (v: string | number, cls = ''): string => `<td class="${cls}">${String(v)}</td>`
const mark = (hit: boolean): string => cell(hit ? '○' : '×', hit ? 'hit' : 'miss')

function render(runs: Run[], truth: Map<string, Truth>): void {
  const byVariant = new Map<string, Run[]>()
  for (const run of runs) {
    const list = byVariant.get(run.variantId) ?? []
    list.push(run)
    byVariant.set(run.variantId, list)
  }

  const rate = (list: Run[], key: 'totalHit' | 'dateHit' | 'merchantHit'): string =>
    `${list.filter((r) => r[key]).length}/${list.length}`
  const mean = (list: Run[], pick: (r: Run) => number): string =>
    list.length === 0 ? '-' : (list.reduce((s, r) => s + pick(r), 0) / list.length).toFixed(0)

  const summary = [...byVariant.entries()]
    .map(
      ([id, list]) =>
        `<tr><td>${id}</td>${cell(rate(list, 'totalHit'), 'num')}${cell(rate(list, 'dateHit'), 'num')}` +
        `${cell(rate(list, 'merchantHit'), 'num')}${cell(mean(list, (r) => r.confidence), 'num')}` +
        `${cell(mean(list, (r) => r.preMs), 'num')}${cell(mean(list, (r) => r.ocrMs), 'num')}</tr>`,
    )
    .join('')

  const detail = runs
    .map(
      (r) =>
        `<tr><td>${r.imageId}</td><td>${r.variantId}</td>${mark(r.totalHit)}${mark(r.dateHit)}${mark(r.merchantHit)}` +
        `${cell(r.confidence.toFixed(0), 'num')}${cell(r.deskewDeg.toFixed(1), 'num')}${cell(r.ocrMs.toFixed(0), 'num')}</tr>`,
    )
    .join('')

  const missingTruth = [...new Set(runs.map((r) => r.imageId))].filter((id) => !truth.has(id))

  el('out').innerHTML =
    `<h2>조합별 요약</h2><table><thead><tr><th>조합</th><th class="num">합계</th><th class="num">날짜</th>` +
    `<th class="num">가게명</th><th class="num">신뢰도</th><th class="num">전처리 ms</th><th class="num">OCR ms</th>` +
    `</tr></thead><tbody>${summary}</tbody></table>` +
    (missingTruth.length > 0
      ? `<p class="note">truth.csv 에 정답이 없는 사진 ${missingTruth.length}장은 모두 ×로 센다 — ${missingTruth.join(', ')}</p>`
      : '') +
    `<h2>사진별</h2><table><thead><tr><th>사진</th><th>조합</th><th>합계</th><th>날짜</th><th>가게명</th>` +
    `<th class="num">신뢰도</th><th class="num">보정°</th><th class="num">OCR ms</th></tr></thead><tbody>${detail}</tbody></table>` +
    `<h2>원시 결과</h2><p><button id="save" type="button">JSON 내려받기</button></p>`

  el('save').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(runs, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `bench-${new Date().toISOString().slice(0, 16).replace(/[:T-]/g, '')}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  })
}

async function run(): Promise<void> {
  const truth = readTruth(truthText())
  const entries = Object.entries(images).sort(([a], [b]) => a.localeCompare(b))
  const runs: Run[] = []
  const failures: string[] = []
  const total = entries.length * VARIANTS.length
  let done = 0

  // 언어 조합마다 일꾼 하나. 만드는 값이 비싸다(모델 내려받기)
  const workers = new Map<string, Awaited<ReturnType<typeof createWorker>>>()
  const workerFor = async (lang: string): Promise<Awaited<ReturnType<typeof createWorker>>> => {
    let worker = workers.get(lang)
    if (worker === undefined) {
      // OEM 1 = LSTM 만. cacheMethod none — traineddata 를 IndexedDB 에 쓰지 않는다(yomenai 와 같은 규칙)
      // shortcut: 엔진·언어 데이터를 tesseract.js 기본 CDN 에서 받는다. 단계 4 에서
      // public/ocr/ 로 옮기고 workerPath·corePath·langPath 를 넘긴다 (yomenai 와 같은 구성).
      // 측정은 Wi-Fi 에서 한 번 돌리면 되는 일이라 지금은 CDN 으로 둔다
      worker = await createWorker(lang, 1, {
        cacheMethod: 'none',
        logger: () => {},
        // 워커 안의 실패는 recognize 를 빈 문자열로 돌려보낼 뿐 예외를 던지지 않는다.
        // 받아 두지 않으면 '전부 0점'이 전처리 탓인지 엔진 탓인지 구분이 안 된다
        errorHandler: (e: unknown) => failures.push(`${lang}: ${String(e)}`),
      })
      workers.set(lang, worker)
    }
    return worker
  }

  try {
    for (const [path, url] of entries) {
      const imageId = (path.split('/').pop() ?? path).replace(/\.[^.]+$/, '')
      const image = await loadImage(url)
      const worker = await workerFor(LANGS[imageId.slice(0, 2)] ?? 'eng')

      for (const variant of VARIANTS) {
        el('progress').textContent = `${++done}/${total} · ${imageId} · ${variant.id}`
        const pre = preprocess(image, variant.pre)
        await worker.setParameters({
          tessedit_pageseg_mode: variant.psm,
          // 안 주면 Tesseract 가 dpi 를 추정하다 흔들린다 (yomenai ocr.ts)
          user_defined_dpi: '300',
          // 조합마다 비워 둔다 — 안 비우면 앞 조합의 문자 제한이 남는다
          tessedit_char_whitelist: '',
          ...variant.params,
        })
        const started = performance.now()
        const { data } = await worker.recognize(pre.canvas)
        runs.push({
          imageId,
          variantId: variant.id,
          text: data.text,
          confidence: data.confidence,
          ocrMs: performance.now() - started,
          preMs: pre.elapsedMs,
          deskewDeg: pre.deskewDeg,
          ...score(truth.get(imageId), data.text),
        })
      }
    }
  } finally {
    await Promise.all([...workers.values()].map((w) => w.terminate()))
  }

  el('progress').textContent =
    failures.length > 0
      ? `끝 · ${runs.length}회 · 엔진 오류 ${failures.length}건: ${failures[0] ?? ''}`
      : `끝 · ${runs.length}회`
  render(runs, truth)
}

function setup(): void {
  const count = Object.keys(images).length
  const truth = readTruth(truthText())
  el('setup').innerHTML =
    count === 0
      ? `<p class="note">측정할 사진이 없다. <code>bench/receipts/</code> 에 영수증 사진을 넣는다. 형식은 <code>bench/README.md</code></p>`
      : `<p>사진 ${count}장 × 조합 ${VARIANTS.length}개 = ${count * VARIANTS.length}회. 정답 ${truth.size}건.` +
        (truth.size === 0 ? ' <b>truth.csv 가 없어 적중은 모두 ×로 나온다.</b>' : '') +
        `</p>`
  const button = el('run') as HTMLButtonElement
  button.disabled = count === 0
  button.addEventListener('click', () => {
    button.disabled = true
    run().catch((e: unknown) => {
      el('progress').textContent = `실패 — ${e instanceof Error ? e.message : String(e)}`
      button.disabled = false
    })
  })
}

setup()
