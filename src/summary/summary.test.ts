// S9 결산 계산 테스트 — 분류 비율의 순서·합, 일자별 빈 날 채우기, 결제수단·단계별 합계, 짧은 금액 표기
import { describe, expect, it } from 'vitest'
import type { Category, Expense } from '../db/schema.ts'
import { categoryShares, compactAmount, dailyTotals, percentText, totalsByMethod, totalsByPhase } from './summary.ts'

const categories: Category[] = [
  { id: 'flight', name: '항공', icon: '', color: '#2d7dd2', isDefault: true, order: 0 },
  { id: 'food', name: '식비', icon: '', color: '#f2a93b', isDefault: true, order: 2 },
  { id: 'transit', name: '교통', icon: '', color: '#1fa98b', isDefault: true, order: 5 },
]

let seq = 0
function e(patch: { [K in keyof Expense]?: Expense[K] | undefined }): Expense {
  seq++
  return {
    id: `e${seq}`, tripId: 't', amount: 1000, currency: 'JPY', amountHome: 9000, paidBy: 'a', splitAmong: ['a'], categoryId: 'food',
    paymentMethod: 'cash', phase: 'trip', spentAt: '2026-12-18T12:00', source: 'manual', createdAt: '2026-12-18T12:00', ...patch,
  } as Expense
}

describe('categoryShares', () => {
  it('큰 금액 순으로 확정분만 나누고 비율 합은 100 이다', () => {
    const rows = categoryShares(
      [e({ categoryId: 'flight', amountHome: 520_000 }), e({ categoryId: 'food', amountHome: 210_400 }), e({ categoryId: 'transit', amountHome: 98_600 }), e({ categoryId: 'food', amountHome: undefined })],
      categories,
    )
    expect(rows.map((r) => [r.name, r.amount])).toEqual([['항공', 520_000], ['식비', 210_400], ['교통', 98_600]])
    expect(rows.reduce((s, r) => s + r.percent, 0)).toBeCloseTo(100)
    expect(percentText(rows[0]!.percent)).toBe('63%')
  })

  it('지워진 분류는 분류 없음으로 묶는다', () => {
    const rows = categoryShares([e({ categoryId: 'gone', amountHome: 100 }), e({ categoryId: 'gone2', amountHome: 50 })], categories)
    expect(rows).toEqual([{ key: '?', name: '분류 없음', color: 'var(--cat-etc)', amount: 150, percent: 100 }])
  })

  it('작은 비율은 1% 미만으로 적는다', () => {
    expect(percentText(0.3)).toBe('1% 미만')
    expect(percentText(0.6)).toBe('1%')
  })
})

describe('dailyTotals', () => {
  it('여행 기간은 빈 날도 0 으로 두고, 준비·귀국 후 지출은 넣지 않는다', () => {
    const days = dailyTotals({ startDate: '2026-12-18', endDate: '2026-12-20' }, [
      e({ spentAt: '2026-12-18T09:00', amountHome: 1000 }),
      e({ spentAt: '2026-12-18T19:00', amountHome: 2000 }),
      e({ spentAt: '2026-12-20T10:00', amountHome: undefined }),
      e({ spentAt: '2026-12-01T10:00', phase: 'prep', amountHome: 500_000 }),
      e({ spentAt: '2026-12-22T10:00', phase: 'after', amountHome: 30_000 }),
    ])
    expect(days).toEqual([
      { date: '2026-12-18', amount: 3000, unconfirmedCount: 0 },
      { date: '2026-12-19', amount: 0, unconfirmedCount: 0 },
      { date: '2026-12-20', amount: 0, unconfirmedCount: 1 },
    ])
  })

  it('손으로 여행 중으로 바꾼 기간 밖 지출과 날짜 없는 여행의 지출도 날짜로 넣는다', () => {
    expect(dailyTotals({ startDate: '2026-12-18', endDate: '2026-12-18' }, [e({ spentAt: '2026-12-17T23:00', amountHome: 700 })]).map((d) => d.date)).toEqual(['2026-12-17', '2026-12-18'])
    expect(dailyTotals({}, [e({ spentAt: '2026-05-02T10:00', amountHome: 700 })])).toEqual([{ date: '2026-05-02', amount: 700, unconfirmedCount: 0 }])
  })
})

describe('totalsByMethod · totalsByPhase', () => {
  it('결제수단·단계로 나누고 미확정은 통화별로 따로 둔다', () => {
    const list = [
      e({ paymentMethod: 'cash', amountHome: 4000 }),
      e({ paymentMethod: 'card', amountHome: undefined, amount: 2980 }),
      e({ paymentMethod: 'card', amountHome: 10_000, phase: 'prep' }),
    ]
    const byMethod = totalsByMethod(list)
    expect(byMethod.cash.home).toBe(4000)
    expect(byMethod.card.home).toBe(10_000)
    expect([...byMethod.card.unconfirmed]).toEqual([['JPY', 2980]])
    const byPhase = totalsByPhase(list)
    expect([byPhase.prep.home, byPhase.trip.home, byPhase.after.count]).toEqual([10_000, 4000, 0])
  })
})

describe('compactAmount', () => {
  it('천은 k, 백만은 M', () => {
    expect(compactAmount(118_300, 'KRW')).toBe('118k')
    expect(compactAmount(1_250_000, 'KRW')).toBe('1.3M')
    expect(compactAmount(2_000_000, 'KRW')).toBe('2M')
    expect(compactAmount(950, 'KRW')).toBe('950')
    expect(compactAmount(123_456, 'USD')).toBe('1k')
  })
})
