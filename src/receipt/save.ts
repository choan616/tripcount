// 확인 화면(S7) 카드 하나를 지출 + 영수증 레코드로 저장한다 — 외화 현금은 그날 환율을 붙이고, 사진은 줄인 사본을 남긴다 (F-08·09·12)
import type { TripCountDatabase } from '../db/index.ts'
import type { Expense, Receipt, Trip } from '../db/schema.ts'
import { formToExpense, type ExpenseForm } from '../expense/form.ts'
import type { OcrResult } from '../ocr/engine.ts'
import type { ParsedReceipt } from '../ocr/parse.ts'
import { getRate, type RateOptions } from '../rates/rates.ts'
import { markOcr, type CardStatus } from './draft.ts'

export interface CardToSave {
  form: ExpenseForm
  status: CardStatus
  /** 저장용으로 줄인 사진 */
  image: Blob
  ocr: OcrResult | null
  parsed: ParsedReceipt | null
  packId: string
}

export interface SaveContext {
  trip: Pick<Trip, 'id' | 'homeCurrency'>
  now: string
  rateOptions: RateOptions
  newId?: () => string
}

/** 환율은 저장할 때 받는다. 못 받으면 원화 미확정으로 남긴다(D-24) */
export async function saveReceiptCard(db: TripCountDatabase, card: CardToSave, ctx: SaveContext): Promise<Expense> {
  const newId = ctx.newId ?? (() => crypto.randomUUID())
  const form = { ...card.form }
  if (form.currency !== ctx.trip.homeCurrency && form.paymentMethod === 'cash' && form.rate.trim() === '') {
    const found = await getRate(db, form.date, form.currency, ctx.trip.homeCurrency, ctx.rateOptions).catch(() => null)
    if (found !== null) form.rate = String(Number(found.rate.toPrecision(6)))
  }
  const expense = markOcr(formToExpense(form, { id: newId(), tripId: ctx.trip.id, homeCurrency: ctx.trip.homeCurrency, now: ctx.now }), card.status)
  const receipt: Receipt = {
    id: newId(),
    expenseId: expense.id,
    image: card.image,
    ocrText: card.ocr?.text ?? '',
    ocrConfidence: card.ocr?.confidence ?? 0,
    parsedFields: card.parsed === null ? { packId: card.packId } : { ...card.parsed, packId: card.packId },
    createdAt: ctx.now,
  }
  const tx = db.transaction(['expenses', 'receipts'], 'readwrite')
  await Promise.all([tx.objectStore('expenses').put(expense), tx.objectStore('receipts').put(receipt), tx.done])
  return expense
}
