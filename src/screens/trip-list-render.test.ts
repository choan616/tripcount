// S1 대표 카드 렌더 테스트 — 예산 진행 막대·잔액과 오늘 쓴 돈이 손계산대로 화면 글자로 나오는지 서버 렌더로 확인한다 (F-13)
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { Expense, Trip } from '../db/schema.ts'
import { groupTrips } from '../trip/order.ts'
import { FeaturedTrip, TripSections } from './TripListScreen.tsx'

const trip: Trip = {
  id: 't', name: '고베', startDate: '2027-01-20', endDate: '2027-01-24', countries: ['JP'], baseCurrency: 'JPY', homeCurrency: 'KRW',
  travelers: [{ id: 'a', name: '초안' }, { id: 'b', name: '민지' }], budget: 1_000_000, createdAt: '2026-12-01T00:00',
}

let seq = 0
function e(patch: { [K in keyof Expense]?: Expense[K] | undefined }): Expense {
  seq++
  return {
    id: `e${seq}`, tripId: 't', amount: 1000, currency: 'JPY', amountHome: 9_380, paidBy: 'a', splitAmong: ['a', 'b'], categoryId: 'food',
    paymentMethod: 'cash', phase: 'trip', spentAt: '2027-01-21T12:00', source: 'manual', createdAt: '2027-01-21T12:00', ...patch,
  } as Expense
}

function render(t: Trip, today: string, expenses: Expense[] | null): { html: string; text: string } {
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(FeaturedTrip, { trip: t, today, expenses })))
  return { html, text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') }
}

const spent = [
  e({ phase: 'prep', currency: 'KRW', amount: 420_000, amountHome: 420_000, spentAt: '2026-12-10T10:00' }),
  e({ amount: 3_200, amountHome: 30_016, spentAt: '2027-01-21T09:00' }),
  e({ amount: 5_220, amountHome: 48_964, spentAt: '2027-01-21T19:00' }),
  e({ amount: 2_000, amountHome: 18_760, spentAt: '2027-01-20T20:00' }),
]

describe('S1 대표 카드', () => {
  it('진행 중이면 오늘 쓴 돈을 현지 통화로, 예산 잔액과 사용 비율을 보인다', () => {
    // 오늘(1/21) ¥3,200 + ¥5,220 = ¥8,420. 사용 420,000 + 30,016 + 48,964 + 18,760 = 517,740 → 52%, 잔액 482,260
    const { html, text } = render(trip, '2027-01-21', spent)
    expect(text).toContain('오늘 쓴 돈 ¥8,420 잔액 ₩482,260')
    expect(text).toContain('예산 ₩1,000,000의 52% 사용')
    expect(html).toContain('width:51.774%')
    expect(text).not.toContain('미확정')
  })

  it('오늘 지출이 없으면 현지 통화 0, 통화가 섞이면 확정 원화와 미확정을 따로 보인다', () => {
    expect(render(trip, '2027-01-22', spent).text).toContain('오늘 쓴 돈 ¥0')
    const mixed = [...spent, e({ currency: 'KRW', amount: 12_000, amountHome: 12_000, spentAt: '2027-01-21T21:00' }), e({ paymentMethod: 'card', amount: 1_500, amountHome: undefined, spentAt: '2027-01-21T22:00' })]
    const { text } = render(trip, '2027-01-21', mixed)
    // 확정 30,016 + 48,964 + 12,000 = 90,980, 카드 ¥1,500 미확정
    expect(text).toContain('₩90,980 + ¥1,500 미확정')
    expect(text).toContain('(미확정 빼고)')
  })

  it('예산을 넘으면 넘은 금액과 100% 막대를 경고색으로 보인다', () => {
    const { html, text } = render({ ...trip, budget: 500_000 }, '2027-01-21', spent)
    expect(text).toContain('넘음 ₩17,740')
    expect(text).toContain('104% 사용')
    expect(html).toContain('budget-fill is-over" style="width:100%"')
  })

  it('출발 전이면 오늘 쓴 돈 없이 예산과 잔액을 보인다', () => {
    const { text } = render(trip, '2026-12-12', spent.slice(0, 1))
    expect(text).toContain('예산 ₩1,000,000 잔액 ₩580,000')
    expect(text).toContain('예산의 42% 사용')
    expect(text).not.toContain('오늘 쓴 돈')
  })

  it('예산이 없으면 진행 중일 때 오늘 쓴 돈만, 출발 전에는 돈 줄이 없다', () => {
    const noBudget = { ...trip }
    delete noBudget.budget
    const ongoing = render(noBudget, '2027-01-21', spent).text
    expect(ongoing).toContain('오늘 쓴 돈 ¥8,420')
    expect(ongoing).not.toContain('예산')
    expect(render(noBudget, '2026-12-12', spent).text).not.toContain('예산')
    // 지출을 읽는 중이면 돈 줄을 그리지 않는다
    expect(render(trip, '2027-01-21', null).text).not.toContain('오늘 쓴 돈')
  })
})

describe('S1 여행 목록 묶음 (D-67)', () => {
  const sections = (trips: Trip[], today: string): string => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(TripSections, { groups: groupTrips(trips, today), today, expenses: {} })))
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  }

  it('여행이 하나여도 대표 여행이 \'다가오는 여행\' 제목 아래 첫 줄로 보인다', () => {
    const text = sections([trip], '2026-12-13')
    expect(text).toMatch(/다가오는 여행 출발까지 38일 .*고베/)
  })

  it('대표 여행은 목록에 한 번만 나오고 다른 여행은 제 묶음에 한 줄씩 나온다', () => {
    const plan: Trip = { ...trip, id: 'p', name: '리스본', countries: ['PT'], createdAt: '2026-12-02T00:00' }
    delete plan.startDate
    delete plan.endDate
    const later: Trip = { ...trip, id: 'l', name: '타이베이', startDate: '2027-03-01', endDate: '2027-03-03' }
    const past: Trip = { ...trip, id: 'o', name: '오사카', startDate: '2025-12-18', endDate: '2025-12-21' }
    const text = sections([past, plan, later, trip], '2026-12-13')
    expect(text.match(/고베/g)).toHaveLength(1)
    expect(text.indexOf('고베')).toBeLessThan(text.indexOf('타이베이'))
    expect(text.indexOf('타이베이')).toBeLessThan(text.indexOf('계획 중'))
    expect(text).toMatch(/계획 중 리스본 .*날짜 정하기 지난 여행 오사카/)
  })

  it('진행 중 여행이 있으면 \'진행 중\' 묶음 첫 줄이 대표 여행이다', () => {
    const text = sections([trip], '2027-01-21')
    expect(text).toMatch(/진행 중 진행 중 · 2일째 고베/)
    expect(text).not.toContain('다가오는 여행')
  })
  it('진행 중·다가올 여행은 모두 카드 줄에 오르고, 둘 이상이면 점이 붙는다 (D-94)', () => {
    const later: Trip = { ...trip, id: 'l', name: '타이베이', startDate: '2027-03-01', endDate: '2027-03-03' }
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(TripSections, { groups: groupTrips([later, trip], '2027-01-21'), today: '2027-01-21', expenses: {} })),
    )
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    expect(text).toMatch(/진행 중 · 다가오는 여행 진행 중 · 2일째 고베 .* 출발까지 39일 .*타이베이/)
    expect(html.match(/class="featured[ "]/g)).toHaveLength(2)
    expect(html.match(/carousel-dot/g)).toHaveLength(3)
    expect(html).toContain('featured is-dim')
  })

  it('카드가 하나면 점 없이 한 장이 폭을 채운다', () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(TripSections, { groups: groupTrips([trip], '2026-12-13'), today: '2026-12-13', expenses: {} })))
    expect(html).toContain('trip-carousel is-single')
    expect(html).not.toContain('carousel-dot')
  })
})
