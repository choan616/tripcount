// 영수증 초안·카드 상태 테스트 — 파서 결과가 폼과 '확인 필요' 표시로 어떻게 옮겨지는지
import { describe, expect, it } from 'vitest'
import type { Expense, ScheduleItem } from '../db/schema.ts'
import type { ParsedReceipt } from '../ocr/parse.ts'
import { cardStatus, draftFromParsed, markOcr } from './draft.ts'

const trip = { startDate: '2026-03-10', endDate: '2026-03-14', baseCurrency: 'JPY', travelers: [{ id: 'a', name: '나' }, { id: 'b', name: '친구' }] }
const items: ScheduleItem[] = [{ id: 's1', tripId: 't', date: '2026-03-12', startTime: '12:00', endTime: '13:30', title: '점심', order: 0 }]
const fallback = { date: '2026-03-11', time: '09:00' }

function parsed(patch: Partial<ParsedReceipt> = {}): ParsedReceipt {
  return {
    currency: 'JPY',
    total: { amount: 2980, confidence: 'high' },
    candidates: [{ amount: 2980, score: 60, reasons: ['합계 라벨'] }],
    date: { value: '2026-03-12', confidence: 'high' },
    time: '12:47',
    merchant: '테스트 라멘',
    paymentMethod: 'card',
    ...patch,
  }
}

describe('draftFromParsed', () => {
  it('읽은 값으로 폼을 채우고 영수증 시각으로 일정을 붙인다', () => {
    const { form, low } = draftFromParsed(trip, items, parsed(), fallback)
    expect(form).toMatchObject({ amount: '2980', currency: 'JPY', date: '2026-03-12', time: '12:47', paymentMethod: 'card', scheduleItemId: 's1', phase: 'trip', categoryId: 'etc', paidBy: 'a', splitAmong: ['a', 'b'] })
    expect(low).toEqual(['merchant'])
  })

  it('못 읽은 날짜·시각은 사진 시각으로 채우고 저신뢰로 표시한다', () => {
    const { form, low } = draftFromParsed(trip, items, parsed({ date: null, time: null, total: { amount: 500, confidence: 'low' } }), fallback)
    expect(form.date).toBe('2026-03-11')
    expect(form.time).toBe('09:00')
    expect(form.scheduleItemId).toBe('')
    expect(low).toEqual(['amount', 'date', 'time', 'merchant'])
  })

  it('인식이 실패하면(파서 결과 없음) 금액이 빈 초안이다', () => {
    const { form, low } = draftFromParsed(trip, items, null, fallback)
    expect(form.amount).toBe('')
    expect(form.currency).toBe('JPY')
    expect(low).toContain('amount')
  })
})

describe('cardStatus', () => {
  const base = draftFromParsed(trip, items, parsed({ total: { amount: 500, confidence: 'low' } }), fallback)
  it('읽는 중 → 수기 입력 → 확인 필요 → 확인됨', () => {
    expect(cardStatus({ reading: true, ...base, confirmed: [] })).toBe('reading')
    expect(cardStatus({ reading: false, form: { ...base.form, amount: '' }, low: base.low, confirmed: [] })).toBe('manual')
    expect(cardStatus({ reading: false, ...base, confirmed: [] })).toBe('review')
    expect(cardStatus({ reading: false, ...base, confirmed: ['amount'] })).toBe('ok')
  })

  it('가게명·시각만 저신뢰면 확인됨이다', () => {
    const d = draftFromParsed(trip, items, parsed({ time: null }), fallback)
    expect(cardStatus({ reading: false, ...d, confirmed: [] })).toBe('ok')
  })
})

it('markOcr 는 출처를 ocr 로, 확인 필요 카드만 needsReview 를 단다', () => {
  const e = { id: 'e', source: 'manual', needsReview: true } as unknown as Expense
  expect(markOcr(e, 'review')).toMatchObject({ source: 'ocr', needsReview: true })
  expect(markOcr(e, 'ok').needsReview).toBeUndefined()
})
