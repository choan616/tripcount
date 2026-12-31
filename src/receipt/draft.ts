// 파서 결과를 지출 폼 초안으로 — 확인 화면(S7) 카드의 상태(읽는 중·확인 필요·확인됨·수기 입력)와 강조할 필드를 정한다 (F-04·08·10)
import type { ExpenseForm } from '../expense/form.ts'
import { matchScheduleItem } from '../expense/form.ts'
import { phaseFor } from '../expense/phase.ts'
import type { Expense, ScheduleItem, Trip } from '../db/schema.ts'
import { minorToInput, parseMoneyInput } from '../money.ts'
import type { ParsedReceipt } from '../ocr/parse.ts'

/** 사용자가 확인할 수 있는 필드. 가게명은 늘 신뢰도가 낮아 강조만 하고 카드 상태에는 넣지 않는다 */
export type DraftField = 'amount' | 'date' | 'time' | 'merchant'

/** 영수증에서 분류를 정하지 않는다 — '기타'로 두고 카드에서 강조한다 */
export const DEFAULT_CATEGORY_ID = 'etc'

export type CardStatus = 'reading' | 'review' | 'ok' | 'manual'

export interface Draft {
  form: ExpenseForm
  /** 저신뢰·못 찾은 필드 */
  low: DraftField[]
}

const pad = (n: number): string => String(n).padStart(2, '0')

/** 사진 파일의 수정 시각을 날짜·시각 대신으로 쓴다. 앨범 사진은 대개 찍은 시각에 가깝다 */
export function fallbackStamp(lastModified: number): { date: string; time: string } {
  const d = new Date(lastModified)
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }
}

export function draftFromParsed(
  trip: Pick<Trip, 'startDate' | 'endDate' | 'travelers' | 'baseCurrency'>,
  items: readonly ScheduleItem[],
  parsed: ParsedReceipt | null,
  fallback: { date: string; time: string },
): Draft {
  const low: DraftField[] = []
  const currency = parsed?.currency ?? trip.baseCurrency
  const total = parsed?.total ?? null
  if (total === null || total.confidence === 'low') low.push('amount')
  const date = parsed?.date?.value ?? fallback.date
  if (parsed?.date == null || parsed.date.confidence === 'low') low.push('date')
  const time = parsed?.time ?? fallback.time
  if (parsed?.time == null) low.push('time')
  const merchant = parsed?.merchant ?? ''
  if (merchant !== '') low.push('merchant')
  return {
    low,
    form: {
      amount: total === null ? '' : minorToInput(total.amount, currency),
      currency,
      categoryId: DEFAULT_CATEGORY_ID,
      paymentMethod: parsed?.paymentMethod ?? 'cash',
      date,
      time,
      scheduleItemId: matchScheduleItem(items, date, time),
      phase: phaseFor(trip, date),
      phaseAuto: true,
      paidBy: trip.travelers[0]?.id ?? '',
      splitAmong: trip.travelers.map((t) => t.id),
      excludeFromSettlement: false,
      merchant,
      memo: '',
      rate: '',
      amountHome: '',
      taxFree: null,
    },
  }
}

/**
 * 읽는 중 / 수기 입력(금액이 비었음) / 확인 필요(확인 안 한 저신뢰 금액·날짜) / 확인됨.
 * 시각·가게명은 틀려도 합계에 영향이 없어 카드 상태를 바꾸지 않는다
 */
export function cardStatus(card: { reading: boolean; form: ExpenseForm; low: readonly DraftField[]; confirmed: readonly DraftField[] }): CardStatus {
  if (card.reading) return 'reading'
  const amount = parseMoneyInput(card.form.amount, card.form.currency)
  if (amount === null || amount === 0) return 'manual'
  const open = card.low.filter((f) => (f === 'amount' || f === 'date') && !card.confirmed.includes(f))
  return open.length > 0 ? 'review' : 'ok'
}

/** 영수증에서 저장한 지출에 붙이는 표시 — 출처는 ocr, 확인하지 않은 카드는 '확인 필요' */
export function markOcr(expense: Expense, status: CardStatus): Expense {
  const marked: Expense = { ...expense, source: 'ocr' }
  if (status === 'review') marked.needsReview = true
  else delete marked.needsReview
  return marked
}
