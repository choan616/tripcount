// S2 폼 검사·조립 고정 — 날짜 짝, 준비 시작일, 예산 파싱, 편집 시 보존할 값
import { describe, expect, it } from 'vitest'
import type { Trip } from '../db/schema.ts'
import { emptyTripForm, formToTrip, removedTravelerIds, tripToForm, validateTripForm, type TripForm } from './form.ts'

let n = 0
const newId = (): string => `id${++n}`

function form(patch: Partial<TripForm> = {}): TripForm {
  return { ...emptyTripForm(newId), name: '오사카 4일', ...patch }
}

describe('validateTripForm', () => {
  it('기본 폼에 이름만 넣으면 통과한다(날짜 없는 계획 중 여행)', () => {
    expect(validateTripForm(form())).toEqual({})
  })
  it('이름이 비면 막는다', () => {
    expect(validateTripForm(form({ name: '  ' })).name).toBeDefined()
  })
  it('날짜는 둘 다 채우거나 둘 다 비운다', () => {
    expect(validateTripForm(form({ startDate: '2026-12-18' })).endDate).toBeDefined()
    expect(validateTripForm(form({ endDate: '2026-12-18' })).startDate).toBeDefined()
    expect(validateTripForm(form({ startDate: '2026-12-18', endDate: '2026-12-17' })).endDate).toContain('앞')
    expect(validateTripForm(form({ startDate: '2026-12-18', endDate: '2026-12-18' }))).toEqual({})
  })
  it('준비 시작일은 출발일과 같거나 앞', () => {
    const dates = { startDate: '2026-12-18', endDate: '2026-12-21' }
    expect(validateTripForm(form({ ...dates, prepStartDate: '2026-11-01' }))).toEqual({})
    expect(validateTripForm(form({ ...dates, prepStartDate: '2026-12-19' })).prepStartDate).toBeDefined()
    expect(validateTripForm(form({ prepStartDate: '2026-11-01' })).prepStartDate).toContain('출발일')
  })
  it('예산은 원화 정수만', () => {
    expect(validateTripForm(form({ budget: '800,000' }))).toEqual({})
    expect(validateTripForm(form({ budget: '80만' })).budget).toBeDefined()
    expect(validateTripForm(form({ budget: '1000.5' })).budget).toBeDefined()
  })
  it('동행자는 한 명 이상, 빈 이름 없이', () => {
    expect(validateTripForm(form({ travelers: [] })).travelers).toBeDefined()
    expect(validateTripForm(form({ travelers: [{ id: 'a', name: ' ' }] })).travelers).toBeDefined()
  })
})

describe('formToTrip', () => {
  const base = { id: 't1', createdAt: '2026-12-12T10:00' }

  it('비운 값은 키째 빼고, 준비 시작일이 출발일과 같으면 저장하지 않는다', () => {
    const trip = formToTrip(form({ name: ' 오사카 ', budget: '' }), base)
    expect(trip.name).toBe('오사카')
    expect('startDate' in trip).toBe(false)
    expect('budget' in trip).toBe(false)
    const same = formToTrip(form({ startDate: '2026-12-18', endDate: '2026-12-21', prepStartDate: '2026-12-18' }), base)
    expect('prepStartDate' in same).toBe(false)
  })

  it('예산을 원화 정수로, 나라·통화는 대문자로', () => {
    const trip = formToTrip(form({ budget: '800,000', country: 'pt', baseCurrency: 'eur' }), base)
    expect(trip.budget).toBe(800000)
    expect(trip.countries).toEqual(['PT'])
    expect(trip.baseCurrency).toBe('EUR')
    expect(trip.homeCurrency).toBe('KRW')
  })

  it('편집하면 만든 시각·테마·추가 방문국을 보존하고 폼과 왕복한다', () => {
    const existing: Trip = {
      id: 't9',
      name: '이베리아',
      startDate: '2027-05-01',
      endDate: '2027-05-10',
      prepStartDate: '2027-03-01',
      countries: ['PT', 'ES'],
      baseCurrency: 'EUR',
      homeCurrency: 'KRW',
      budget: 3_000_000,
      travelers: [{ id: 'p1', name: '나' }],
      themeSlug: 'lisbon',
      createdAt: '2026-12-01T09:00',
    }
    const round = formToTrip(tripToForm(existing), { id: 't9', createdAt: 'ignored' }, existing)
    expect(round).toEqual(existing)
  })
})

describe('정산 켜고 끄기', () => {
  it('새 여행은 정산이 켜져 있고, 끄면 settlementOff만 남는다', () => {
    expect(emptyTripForm(newId).settlement).toBe(true)
    const base = { id: 't1', createdAt: '2026-12-12T09:00' }
    expect(formToTrip(form(), base).settlementOff).toBeUndefined()
    const off = formToTrip(form({ settlement: false }), base)
    expect(off.settlementOff).toBe(true)
    expect(tripToForm(off).settlement).toBe(false)
    expect(formToTrip(tripToForm(off), base, off)).toEqual(off)
  })
})

describe('removedTravelerIds', () => {
  it('빠진 사람만', () => {
    expect(removedTravelerIds([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], [{ id: 'b', name: 'B2' }])).toEqual(['a'])
  })
})
