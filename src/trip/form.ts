// S2 여행 만들기·편집 폼의 값 검사와 Trip 조립 — 화면과 떼어 테스트로 고정한다 (F-01)
import type { Traveler, Trip } from '../db/schema.ts'
import { minorToInput, parseMoneyInput } from '../money.ts'
import { countryByCode } from './countries.ts'
import { isIsoDate } from './dates.ts'

export interface TripForm {
  name: string
  startDate: string
  endDate: string
  prepStartDate: string
  /** ISO 3166-1 alpha-2 */
  country: string
  baseCurrency: string
  /** homeCurrency 금액 입력 그대로 */
  budget: string
  travelers: Traveler[]
  /** 동행자끼리 정산하기. 동행자가 한 명이면 화면에 안 보인다 */
  settlement: boolean
}

export type TripFormErrors = Partial<Record<keyof TripForm, string>>

export const HOME_CURRENCY = 'KRW'

export function emptyTripForm(newId: () => string): TripForm {
  return {
    name: '',
    startDate: '',
    endDate: '',
    prepStartDate: '',
    country: 'JP',
    baseCurrency: countryByCode('JP')!.currency,
    budget: '',
    travelers: [{ id: newId(), name: '나' }],
    settlement: true,
  }
}

export function tripToForm(trip: Trip): TripForm {
  return {
    name: trip.name,
    startDate: trip.startDate ?? '',
    endDate: trip.endDate ?? '',
    prepStartDate: trip.prepStartDate ?? '',
    country: trip.countries[0] ?? '',
    baseCurrency: trip.baseCurrency,
    budget: trip.budget === undefined ? '' : minorToInput(trip.budget, trip.homeCurrency),
    travelers: trip.travelers.map((t) => ({ ...t })),
    settlement: trip.settlementOff !== true,
  }
}

/** 오류가 없으면 빈 객체. 날짜는 둘 다 비우거나(계획 중) 둘 다 채운다 */
export function validateTripForm(form: TripForm, homeCurrency = HOME_CURRENCY): TripFormErrors {
  const errors: TripFormErrors = {}
  if (form.name.trim() === '') errors.name = '여행 이름을 적어 주세요'
  const start = form.startDate
  const end = form.endDate
  if (start !== '' && !isIsoDate(start)) errors.startDate = '날짜 형식이 맞지 않아요'
  if (end !== '' && !isIsoDate(end)) errors.endDate = '날짜 형식이 맞지 않아요'
  if ((start === '') !== (end === '')) {
    errors[start === '' ? 'startDate' : 'endDate'] = '출발일과 귀국일을 같이 정하거나 같이 비워 주세요'
  } else if (start !== '' && end !== '' && end < start) {
    errors.endDate = '귀국일이 출발일보다 앞이에요'
  }
  if (form.prepStartDate !== '') {
    if (!isIsoDate(form.prepStartDate)) errors.prepStartDate = '날짜 형식이 맞지 않아요'
    else if (start === '') errors.prepStartDate = '출발일을 먼저 정해 주세요'
    else if (form.prepStartDate > start) errors.prepStartDate = '준비 시작일은 출발일과 같거나 앞이어야 해요'
  }
  if (!/^[A-Za-z]{2}$/.test(form.country)) errors.country = '나라를 골라 주세요'
  if (!/^[A-Za-z]{3}$/.test(form.baseCurrency)) errors.baseCurrency = '통화를 골라 주세요'
  if (form.budget.trim() !== '' && parseMoneyInput(form.budget, homeCurrency) === null) {
    errors.budget = '금액을 숫자로 적어 주세요'
  }
  if (form.travelers.length === 0) errors.travelers = '한 명 이상 있어야 해요'
  else if (form.travelers.some((t) => t.name.trim() === '')) errors.travelers = '빈 이름이 있어요'
  return errors
}

/**
 * 검사를 통과한 폼으로 Trip 을 만든다. existing 이 있으면 id·만든 시각·테마와
 * 두 번째 이후 방문 국가(폼은 첫 나라만 고친다)를 그대로 둔다
 */
export function formToTrip(form: TripForm, base: { id: string; createdAt: string }, existing?: Trip): Trip {
  const homeCurrency = existing?.homeCurrency ?? HOME_CURRENCY
  const trip: Trip = {
    id: base.id,
    name: form.name.trim(),
    countries: [form.country.toUpperCase(), ...(existing?.countries.slice(1) ?? [])],
    baseCurrency: form.baseCurrency.toUpperCase(),
    homeCurrency,
    travelers: form.travelers.map((t) => ({ id: t.id, name: t.name.trim() })),
    createdAt: existing?.createdAt ?? base.createdAt,
  }
  if (form.startDate !== '') {
    trip.startDate = form.startDate
    trip.endDate = form.endDate
    // 준비 시작일을 비우면 출발일과 같게 본다 (schema 주석) — 굳이 저장하지 않는다
    if (form.prepStartDate !== '' && form.prepStartDate < form.startDate) trip.prepStartDate = form.prepStartDate
  }
  const budget = form.budget.trim() === '' ? null : parseMoneyInput(form.budget, homeCurrency)
  if (budget !== null) trip.budget = budget
  if (!form.settlement) trip.settlementOff = true
  if (existing?.themeSlug !== undefined) trip.themeSlug = existing.themeSlug
  return trip
}

/** 편집 전에 있었는데 폼에서 빠진 동행자 id */
export function removedTravelerIds(before: readonly Traveler[], after: readonly Traveler[]): string[] {
  const kept = new Set(after.map((t) => t.id))
  return before.filter((t) => !kept.has(t.id)).map((t) => t.id)
}
