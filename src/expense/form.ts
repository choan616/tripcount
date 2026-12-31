// S6 지출 입력 폼의 값 검사와 Expense 조립 — 현금은 환율로 원화를 채우고, 카드는 명세서 원화를 따로 받거나 미확정으로 둔다 (F-05·06·12·23)
import type { CurrencyCode, Expense, ExpensePhase, PaymentMethod, ScheduleItem, Traveler } from '../db/schema.ts'
import { formatMoney, minorToInput, parseMoneyInput } from '../money.ts'
import { isIsoDate } from '../trip/dates.ts'
import { convertMinor } from './convert.ts'
import { toTaxFree, type TaxFreeForm } from './taxFree.ts'

export interface ExpenseForm {
  amount: string
  currency: CurrencyCode
  categoryId: string
  paymentMethod: PaymentMethod
  date: string
  time: string
  /** '' 이면 그날의 미배정 */
  scheduleItemId: string
  phase: ExpensePhase
  /** 사용자가 단계를 직접 고르기 전까지는 날짜를 따라간다 */
  phaseAuto: boolean
  paidBy: string
  splitAmong: string[]
  /** 체크하면 정산에서 뺀다 */
  excludeFromSettlement: boolean
  merchant: string
  memo: string
  /** 현금·외화일 때 1 현지 통화 = ? 홈 통화. 비우면 원화 미확정 */
  rate: string
  /** 카드·외화일 때 명세서의 원화. 비우면 원화 미확정 */
  amountHome: string
  /** 일본 면세로 샀으면 여권 주인과 환급 등록 여부. 아니면 null (D-154) */
  taxFree: TaxFreeForm | null
}

export type ExpenseFormErrors = Partial<Record<keyof ExpenseForm, string>>

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/

/** 환율 입력. 쉼표는 무시하고 양수만 받는다 */
export function parseRateInput(text: string): number | null {
  const clean = text.replace(/[,\s]/g, '')
  if (!/^\d+(\.\d+)?$/.test(clean)) return null
  const n = Number(clean)
  return n > 0 && Number.isFinite(n) ? n : null
}

/** 화면에 보여 줄 환율. 원 단위 환율은 소수 둘째 자리면 충분하고, 1 보다 작은 값(1원 = 0.11엔)은 넷째 자리까지 */
export function formatRate(rate: number): string {
  return String(Number(rate.toFixed(rate >= 1 ? 2 : 4)))
}

export function validateExpenseForm(form: ExpenseForm, homeCurrency: CurrencyCode, travelers: readonly Traveler[]): ExpenseFormErrors {
  const errors: ExpenseFormErrors = {}
  const amount = parseMoneyInput(form.amount, form.currency)
  if (form.amount.trim() === '') errors.amount = '금액을 적어 주세요'
  else if (amount === null) errors.amount = '금액 형식이 맞지 않아요'
  else if (amount === 0) errors.amount = '0보다 큰 금액을 적어 주세요'
  if (form.categoryId === '') errors.categoryId = '분류를 골라 주세요'
  if (!isIsoDate(form.date)) errors.date = '날짜를 골라 주세요'
  if (!CLOCK.test(form.time)) errors.time = '시간을 골라 주세요'
  const ids = new Set(travelers.map((t) => t.id))
  if (!ids.has(form.paidBy)) errors.paidBy = '낸 사람을 골라 주세요'
  if (form.splitAmong.length === 0 || form.splitAmong.some((id) => !ids.has(id))) errors.splitAmong = '나눌 사람을 한 명 이상 골라 주세요'
  if (form.currency !== homeCurrency) {
    if (form.paymentMethod === 'cash' && form.rate.trim() !== '' && parseRateInput(form.rate) === null) errors.rate = '환율 형식이 맞지 않아요'
    if (form.paymentMethod === 'card' && form.amountHome.trim() !== '' && parseMoneyInput(form.amountHome, homeCurrency) === null) {
      errors.amountHome = '금액 형식이 맞지 않아요'
    }
  }
  return errors
}

export interface ExpenseBase {
  id: string
  tripId: string
  homeCurrency: CurrencyCode
  now: string
}

/**
 * 검사를 통과한 폼만 넣는다. 홈 통화 지출은 결제수단과 상관없이 원화가 곧 금액이다.
 * 외화 현금은 환율이 있으면 원화를 계산해 환율과 함께 남기고, 외화 카드는 사용자가 친 원화만 남긴다(환율 없음)
 */
export function formToExpense(form: ExpenseForm, base: ExpenseBase, existing?: Expense): Expense {
  const amount = parseMoneyInput(form.amount, form.currency)!
  const expense: Expense = {
    id: base.id,
    tripId: base.tripId,
    amount,
    currency: form.currency,
    paidBy: form.paidBy,
    splitAmong: [...form.splitAmong],
    categoryId: form.categoryId,
    paymentMethod: form.paymentMethod,
    phase: form.phase,
    spentAt: `${form.date}T${form.time}`,
    source: existing?.source ?? 'manual',
    createdAt: existing?.createdAt ?? base.now,
  }
  if (form.excludeFromSettlement) expense.excludeFromSettlement = true
  if (form.scheduleItemId !== '') expense.scheduleItemId = form.scheduleItemId
  const merchant = form.merchant.trim()
  if (merchant !== '') expense.merchant = merchant
  const memo = form.memo.trim()
  if (memo !== '') expense.memo = memo
  const taxFree = toTaxFree(form.taxFree, existing?.taxFree)
  if (taxFree !== undefined) expense.taxFree = taxFree
  if (existing?.syncedAt !== undefined) expense.syncedAt = existing.syncedAt
  // 사진 링크는 올린 기기가 맞추기 뒤에 고친다. 폼 저장이 지우지 않게 그대로 둔다 (D-61)
  if (existing?.receiptPhoto !== undefined) expense.receiptPhoto = existing.receiptPhoto

  if (form.currency === base.homeCurrency) {
    expense.rateToHome = 1
    expense.amountHome = amount
  } else if (form.paymentMethod === 'cash') {
    const rate = parseRateInput(form.rate)
    if (rate !== null) {
      expense.rateToHome = rate
      expense.amountHome = convertMinor(amount, form.currency, base.homeCurrency, rate)
    }
  } else {
    const home = form.amountHome.trim() === '' ? null : parseMoneyInput(form.amountHome, base.homeCurrency)
    if (home !== null) expense.amountHome = home
  }
  return expense
}

export function expenseToForm(expense: Expense, homeCurrency: CurrencyCode): ExpenseForm {
  const foreign = expense.currency !== homeCurrency
  return {
    amount: minorToInput(expense.amount, expense.currency),
    currency: expense.currency,
    categoryId: expense.categoryId,
    paymentMethod: expense.paymentMethod,
    date: expense.spentAt.slice(0, 10),
    time: expense.spentAt.slice(11, 16),
    scheduleItemId: expense.scheduleItemId ?? '',
    phase: expense.phase,
    phaseAuto: false,
    paidBy: expense.paidBy,
    splitAmong: [...expense.splitAmong],
    excludeFromSettlement: expense.excludeFromSettlement === true,
    merchant: expense.merchant ?? '',
    memo: expense.memo ?? '',
    rate: foreign && expense.paymentMethod === 'cash' && expense.rateToHome !== undefined ? String(expense.rateToHome) : '',
    amountHome: foreign && expense.paymentMethod === 'card' && expense.amountHome !== undefined ? minorToInput(expense.amountHome, homeCurrency) : '',
    taxFree: expense.taxFree === undefined ? null : { passport: expense.taxFree.passport, registered: expense.taxFree.registered === true },
  }
}

/**
 * 시각이 시작·끝 사이에 드는 그날 일정. 둘 다 적힌 일정만 본다 — 끝이 없으면 범위를 알 수 없다.
 * 겹치면 먼저 시작한 일정. 맞는 게 없으면 ''(미배정). 영수증 자동 연결(단계 4)의 바탕이다 (F-04)
 */
export function matchScheduleItem(items: readonly ScheduleItem[], date: string, time: string): string {
  const hit = items
    .filter((i) => i.date === date && i.startTime !== undefined && i.endTime !== undefined && i.startTime <= time && time <= i.endTime)
    .sort((a, b) => (a.startTime! < b.startTime! ? -1 : a.startTime! > b.startTime! ? 1 : a.order - b.order))[0]
  return hit?.id ?? ''
}

/** 저장 알림 글. 가게 이름이 있으면 가게, 없으면 분류 이름으로 부른다 — "라멘 ¥1,200 저장했어요" */
export function expenseSavedText(expense: Pick<Expense, 'merchant' | 'amount' | 'currency'>, categoryName: string | undefined): string {
  const name = expense.merchant?.trim() || categoryName?.trim() || '지출'
  return `${name} ${formatMoney(expense.amount, expense.currency)} 저장했어요`
}
