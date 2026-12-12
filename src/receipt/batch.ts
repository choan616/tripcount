// 영수증 일괄 등록 대기열 — 고른 사진을 카드로 바로 만들고 OCR 을 한 장씩 차례로 돌린다. 화면을 떠나도 메모리에서 계속 읽는다 (F-21)
import { useSyncExternalStore } from 'react'
import { openTripCountDB } from '../db/index.ts'
import type { ScheduleItem, Trip } from '../db/schema.ts'
import { listScheduleItems } from '../db/trips.ts'
import type { ExpenseForm } from '../expense/form.ts'
import { recognizeReceipt, type OcrResult } from '../ocr/engine.ts'
import { ocrLangsFor, packForCountries } from '../ocr/locale/index.ts'
import { parseReceipt, type ParsedReceipt } from '../ocr/parse.ts'
import { draftFromParsed, fallbackStamp, type DraftField } from './draft.ts'

export interface BatchCard {
  id: string
  /** 원본 사진. 영역 지정이 원본 해상도에서 잘라 읽는다 */
  file: Blob
  /** 썸네일·영역 지정 화면에 쓰는 object URL */
  url: string
  reading: boolean
  /** 인식 자체가 실패했다(엔진·네트워크) — 수기 입력 카드로 보인다 */
  error: string | null
  ocr: OcrResult | null
  parsed: ParsedReceipt | null
  form: ExpenseForm
  low: DraftField[]
  /** 사용자가 고르거나 고친 필드 */
  confirmed: DraftField[]
}

export interface Batch {
  trip: Trip
  packId: string
  cards: BatchCard[]
}

let batch: Batch | null = null
const listeners = new Set<() => void>()
let items: ScheduleItem[] = []
let pumping = false

function emit(): void {
  for (const l of listeners) l()
}

function setCards(update: (cards: BatchCard[]) => BatchCard[]): void {
  if (batch === null) return
  batch = { ...batch, cards: update(batch.cards) }
  emit()
}

export function useBatch(): Batch | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => batch,
  )
}

/** 사진을 더한다. 다른 여행의 대기열이 남아 있으면 버리고 새로 시작한다 */
export function addReceipts(trip: Trip, files: readonly File[]): void {
  if (files.length === 0) return
  if (batch !== null && batch.trip.id !== trip.id) clearBatch()
  if (batch === null) batch = { trip, packId: packForCountries(trip.countries).id, cards: [] }
  const added = files.map((file): BatchCard => {
    const draft = draftFromParsed(trip, [], null, fallbackStamp(file.lastModified))
    return { id: crypto.randomUUID(), file, url: URL.createObjectURL(file), reading: true, error: null, ocr: null, parsed: null, ...draft, confirmed: [] }
  })
  setCards((cards) => [...cards, ...added])
  void pump()
}

export function updateCard(id: string, patch: Partial<BatchCard>): void {
  setCards((cards) => cards.map((c) => (c.id === id ? { ...c, ...patch } : c)))
}

export function removeCard(id: string): void {
  const card = batch?.cards.find((c) => c.id === id)
  if (card !== undefined) URL.revokeObjectURL(card.url)
  setCards((cards) => cards.filter((c) => c.id !== id))
  if (batch !== null && batch.cards.length === 0) clearBatch()
}

export function clearBatch(): void {
  for (const c of batch?.cards ?? []) URL.revokeObjectURL(c.url)
  batch = null
  emit()
}

/** 일정 목록은 대기열을 돌리기 시작할 때 한 번 읽는다. 일정 자동 연결에 쓴다 (F-04) */
async function pump(): Promise<void> {
  if (pumping) return
  pumping = true
  try {
    let loadedFor: string | null = null
    for (;;) {
      if (batch === null) return
      const next = batch.cards.find((c) => c.reading)
      if (next === undefined) return
      const { trip } = batch
      if (loadedFor !== trip.id) {
        items = await listScheduleItems(await openTripCountDB(), trip.id).catch(() => [])
        loadedFor = trip.id
      }
      const pack = packForCountries(trip.countries)
      try {
        const ocr = await recognizeReceipt(next.file, ocrLangsFor(pack))
        const range = trip.startDate === undefined ? undefined : { from: trip.prepStartDate ?? trip.startDate, to: trip.endDate ?? trip.startDate }
        const parsed = parseReceipt(ocr.text, pack, { defaultCurrency: trip.baseCurrency, ...(range === undefined ? {} : { dateRange: range }) })
        const draft = draftFromParsed(trip, items, parsed, fallbackStamp(next.file instanceof File ? next.file.lastModified : Date.now()))
        updateCard(next.id, { reading: false, ocr, parsed, ...draft })
      } catch (e) {
        updateCard(next.id, { reading: false, error: e instanceof Error ? e.message : String(e) })
      }
    }
  } finally {
    pumping = false
  }
}

/** 확인 화면이 일정 칩을 그릴 때 쓴다. 대기열이 읽어 둔 값과 같다 */
export function batchScheduleItems(): readonly ScheduleItem[] {
  return items
}
