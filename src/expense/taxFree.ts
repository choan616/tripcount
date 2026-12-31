// 일본 면세(리펀드) 지출 — 어느 여행에서 칸을 보일지, 영수증 글의 면세 문구 찾기, 출국 날 확인 목록을 여권별로 묶기 (F-31, D-154)
import type { Expense, TaxFree, Traveler, Trip } from '../db/schema.ts'

/** 폼 값. null 이면 면세로 산 것이 아니다 */
export type TaxFreeForm = Pick<TaxFree, 'passport'> & { registered: boolean }

export type TaxFreeExpense = Expense & { taxFree: TaxFree }

/** 출국 때 세관 확인을 받아 돌려받는 방식은 일본만 다룬다. 다른 나라는 절차가 달라 칸을 보이지 않는다 */
export function usesTaxFree(trip: Pick<Trip, 'countries'>): boolean {
  return trip.countries.some((c) => c.toUpperCase() === 'JP')
}

/**
 * 영수증 글에 면세 문구가 있는지. 매장마다 찍히는 말이 달라 제안에만 쓰고 저절로 켜지 않는다.
 * jpn 모델이 글자 사이에 넣는 공백은 뗀다
 */
export function mentionsTaxFree(ocrText: string): boolean {
  const text = ocrText.normalize('NFKC').toUpperCase().replace(/\s+/g, '')
  return /免税|TAX-?FREE|TAX-?REFUND|リファンド/.test(text)
}

/** 폼 값을 저장할 모양으로. 여권 주인이 그대로면 이미 받은 세관 확인을 지우지 않는다 */
export function toTaxFree(form: TaxFreeForm | null, existing?: TaxFree): TaxFree | undefined {
  if (form === null) return undefined
  const out: TaxFree = { passport: form.passport }
  if (form.registered) out.registered = true
  if (existing?.checked === true && existing.passport === form.passport) out.checked = true
  return out
}

export interface PassportGroup {
  /** 목록에서 빠진 동행자면 null */
  traveler: Traveler | null
  expenses: TaxFreeExpense[]
}

export function taxFreeExpenses(expenses: readonly Expense[]): TaxFreeExpense[] {
  return expenses.filter((e): e is TaxFreeExpense => e.taxFree !== undefined)
}

/** 아직 세관 확인을 받지 않은 건수 */
export function uncheckedCount(expenses: readonly Expense[]): number {
  return taxFreeExpenses(expenses).filter((e) => e.taxFree.checked !== true).length
}

/** 여권 주인마다 묶는다. 단말기에는 여권 주인이 자기 여권을 대므로 사람별로 봐야 한다. 순서는 동행자 순, 안에서는 산 순서 */
export function groupByPassport(expenses: readonly Expense[], travelers: readonly Traveler[]): PassportGroup[] {
  const list = taxFreeExpenses(expenses)
  const known = new Set(travelers.map((t) => t.id))
  const groups: PassportGroup[] = travelers.map((traveler) => ({ traveler, expenses: list.filter((e) => e.taxFree.passport === traveler.id) }))
  groups.push({ traveler: null, expenses: list.filter((e) => !known.has(e.taxFree.passport)) })
  return groups.filter((g) => g.expenses.length > 0)
}
