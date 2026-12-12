// CSV 내보내기 단위 테스트 — 열 순서, 이스케이프, 원화 미확정 빈칸, 소수 통화 표시 단위, 파일 이름
import { describe, expect, it } from 'vitest'
import type { Category, Expense, ScheduleItem, Trip } from '../db/schema.ts'
import { buildExpenseCsv, CSV_BOM, csvField, csvFileName, sheetName } from './csv.ts'

const trip: Trip = {
  id: 't', name: '고베', startDate: '2027-01-20', endDate: '2027-01-24', countries: ['JP'], baseCurrency: 'JPY', homeCurrency: 'KRW',
  travelers: [{ id: 'a', name: '초안' }, { id: 'b', name: '민지' }], createdAt: '2026-12-01T00:00',
}
const categories: Category[] = [{ id: 'food', name: '식비', icon: '', color: '#f2a93b', isDefault: true, order: 1 }]
const scheduleItems: ScheduleItem[] = [{ id: 's1', tripId: 't', date: '2027-01-20', title: '하버랜드', order: 0 }]

function e(patch: Partial<Expense>, unset: (keyof Expense)[] = []): Expense {
  const expense: Expense = {
    id: 'e1', tripId: 't', amount: 1200, currency: 'JPY', rateToHome: 9.38, amountHome: 11256, paidBy: 'a', splitAmong: ['a', 'b'],
    categoryId: 'food', paymentMethod: 'cash', phase: 'trip', spentAt: '2027-01-20T12:30', source: 'manual', createdAt: '2027-01-20T12:31', ...patch,
  }
  for (const k of unset) delete expense[k]
  return expense
}

function lines(csv: string): string[] {
  return csv.split('\r\n')
}

describe('csvField', () => {
  it('쉼표·따옴표·줄바꿈이 있을 때만 감싼다', () => {
    expect(csvField('라멘')).toBe('라멘')
    expect(csvField('a,b')).toBe('"a,b"')
    expect(csvField('그 "집"')).toBe('"그 ""집"""')
    expect(csvField('첫 줄\n둘째 줄')).toBe('"첫 줄\n둘째 줄"')
    expect(csvField('')).toBe('')
  })
})

describe('buildExpenseCsv', () => {
  it('머리줄은 지출원장 열 순서다', () => {
    expect(lines(buildExpenseCsv({ trip, expenses: [], categories, scheduleItems }))[0]).toBe(
      'id,날짜,시간,여행,단계,분류,일정,가게명,원래 금액,통화,환율,원화 금액,결제수단,낸 사람,나눌 사람,정산 제외,메모',
    )
  })

  it('지출 한 건을 이름으로 풀어 쓴다', () => {
    const csv = buildExpenseCsv({ trip, expenses: [e({ scheduleItemId: 's1', merchant: '로손', memo: '물' })], categories, scheduleItems })
    expect(lines(csv)[1]).toBe('e1,2027-01-20,12:30,고베,여행 중,식비,하버랜드,로손,1200,JPY,9.38,11256,현금,초안,"초안, 민지",,물')
    expect(csv.endsWith('\r\n')).toBe(true)
    expect(csv.startsWith(CSV_BOM)).toBe(false)
  })

  it('원화 미확정 카드 지출은 환율·원화 금액이 빈칸이고 정산 제외를 표시한다', () => {
    const csv = buildExpenseCsv({
      trip, expenses: [e({ paymentMethod: 'card', excludeFromSettlement: true }, ['rateToHome', 'amountHome'])], categories, scheduleItems,
    })
    expect(lines(csv)[1]).toBe('e1,2027-01-20,12:30,고베,여행 중,식비,,,1200,JPY,,,카드,초안,"초안, 민지",예,')
  })

  it('소수 통화는 표시 단위로, 1000 이 넘어도 쉼표 없이 쓴다', () => {
    const csv = buildExpenseCsv({ trip, expenses: [e({ amount: 123405, currency: 'USD', rateToHome: 1400, amountHome: 1727670 })], categories, scheduleItems })
    expect(lines(csv)[1]).toContain(',1234.05,USD,1400,1727670,')
  })

  it('가게명·메모의 쉼표·따옴표·줄바꿈을 이스케이프한다', () => {
    const csv = buildExpenseCsv({ trip, expenses: [e({ merchant: '스타벅스, 산노미야', memo: '"추천"\n다시 갈 곳' })], categories, scheduleItems })
    expect(csv).toContain(',"스타벅스, 산노미야",')
    expect(csv).toContain(',"""추천""\n다시 갈 곳"\r\n')
  })

  it('쓴 시각순으로 놓고, 지워진 동행자·분류는 id 로 남긴다', () => {
    const csv = buildExpenseCsv({
      trip,
      expenses: [e({ id: 'late', spentAt: '2027-01-21T09:00' }), e({ id: 'early', spentAt: '2027-01-20T08:00', paidBy: 'gone', categoryId: 'old', splitAmong: ['gone'] })],
      categories, scheduleItems,
    })
    const rows = lines(csv)
    expect(rows[1]).toBe('early,2027-01-20,08:00,고베,여행 중,old,,,1200,JPY,9.38,11256,현금,gone,gone,,')
    expect(rows[2]?.startsWith('late,')).toBe(true)
  })
})

describe('csvFileName', () => {
  it('여행 이름과 날짜로 짓고 못 쓰는 글자를 바꾼다', () => {
    expect(csvFileName('고베', '2026-12-12')).toBe('tripcount-고베-2026-12-12.csv')
    expect(csvFileName(' 오사카/교토  2박 ', '2026-12-12')).toBe('tripcount-오사카_교토 2박-2026-12-12.csv')
    expect(csvFileName('  ', '2026-12-12')).toBe('tripcount-여행-2026-12-12.csv')
  })

  it('시트 이름은 .csv 를 뺀 같은 이름이다', () => {
    expect(sheetName('고베', '2026-12-12')).toBe('tripcount-고베-2026-12-12')
  })
})
