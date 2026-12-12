// 결산 계산 테스트 — 분류 비율의 순서·합, 일자별 빈 날 채우기, 결제수단·단계별 합계, 짧은 금액 표기, 예산 진행·오늘 지출·평균
import { describe, expect, it } from 'vitest'
import type { Category, Expense, Traveler } from '../db/schema.ts'
import { averages, budgetBarWidth, budgetProgress, categoryShares, compactAmount, dailyTotals, expensesOn, percentText, totalsByMethod, totalsByPhase } from './summary.ts'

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

describe('budgetProgress', () => {
  it('예산이 없으면 null', () => {
    expect(budgetProgress({}, [e({})])).toBeNull()
  })

  it('확정분만 사용으로 셈하고 미확정은 건수로 남긴다', () => {
    // 손계산: 120,000 + 54,000 = 174,000 / 300,000 = 58%, 남음 126,000
    const p = budgetProgress({ budget: 300_000 }, [e({ amountHome: 120_000 }), e({ amountHome: 54_000 }), e({ amountHome: undefined })])!
    expect(p.used).toBe(174_000)
    expect(p.remaining).toBe(126_000)
    expect(percentText(p.percent)).toBe('58%')
    expect(p.unconfirmedCount).toBe(1)
    expect(budgetBarWidth(p)).toBeCloseTo(58)
  })

  it('넘으면 남은 돈이 음수이고 막대는 100% 에서 멈춘다', () => {
    const p = budgetProgress({ budget: 100_000 }, [e({ amountHome: 130_000 })])!
    expect(p.remaining).toBe(-30_000)
    expect(percentText(p.percent)).toBe('130%')
    expect(budgetBarWidth(p)).toBe(100)
  })

  it('예산 0원에 쓴 돈이 있으면 넘은 것으로 본다', () => {
    const p = budgetProgress({ budget: 0 }, [e({ amountHome: 1 })])!
    expect(p.remaining).toBe(-1)
    expect(budgetBarWidth(p)).toBe(100)
    expect(budgetBarWidth(budgetProgress({ budget: 0 }, [])!)).toBe(0)
  })
})

describe('expensesOn', () => {
  it('spentAt 날짜가 같은 지출만 고른다', () => {
    const rows = expensesOn([e({ spentAt: '2026-12-19T00:05' }), e({ spentAt: '2026-12-18T23:59' }), e({ spentAt: '2026-12-19T21:00' })], '2026-12-19')
    expect(rows.map((r) => r.spentAt)).toEqual(['2026-12-19T00:05', '2026-12-19T21:00'])
  })
})

describe('averages', () => {
  const two: Traveler[] = [{ id: 'a', name: '초안' }, { id: 'b', name: '민지' }]
  const trip = { startDate: '2026-12-18', endDate: '2026-12-21', travelers: two }
  const rows = [
    e({ phase: 'prep', amountHome: 400_000, spentAt: '2026-12-01T10:00' }),
    e({ phase: 'trip', amountHome: 90_000, spentAt: '2026-12-18T19:00' }),
    e({ phase: 'trip', amountHome: 35_000, spentAt: '2026-12-19T12:00' }),
    e({ phase: 'trip', amountHome: undefined, spentAt: '2026-12-19T13:00' }),
  ]

  it('1인당은 전체 확정 합계 ÷ 동행자 수', () => {
    // 손계산: 525,000 ÷ 2 = 262,500
    expect(averages(trip, rows, '2026-12-25').perPerson).toEqual({ amount: 262_500, people: 2 })
  })

  it('혼자면 1인당을 내지 않는다', () => {
    expect(averages({ ...trip, travelers: [two[0]!] }, rows, '2026-12-25').perPerson).toBeNull()
  })

  it('지난 여행의 하루 평균은 여행 중 확정 합계 ÷ 여행 일수', () => {
    // 손계산: 125,000 ÷ 4 = 31,250
    const a = averages(trip, rows, '2026-12-25')
    expect(a.perDay).toEqual({ amount: 31_250, days: 4 })
    expect(a.dayUnconfirmedCount).toBe(1)
    expect(a.personUnconfirmedCount).toBe(1)
  })

  it('진행 중이면 오늘까지 지난 날수로 나눈다', () => {
    // 손계산: 2일째, 125,000 ÷ 2 = 62,500
    expect(averages(trip, rows, '2026-12-19').perDay).toEqual({ amount: 62_500, days: 2 })
  })

  it('반올림한다', () => {
    const three = [...two, { id: 'c', name: '준호' }]
    expect(averages({ ...trip, travelers: three }, [e({ amountHome: 100_000 })], '2026-12-25').perPerson).toEqual({ amount: 33_333, people: 3 })
  })

  it('시작 전이거나 날짜가 없으면 하루 평균을 숨긴다', () => {
    expect(averages(trip, rows, '2026-12-10').perDay).toBeNull()
    expect(averages({ travelers: two }, rows, '2026-12-25').perDay).toBeNull()
  })
})
