// S9 결산·정산 화면 렌더 테스트 — 손계산한 정산 결과와 분류 비율이 화면 글자로 그대로 나오는지 서버 렌더로 확인한다
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { Category, Expense, Trip } from '../db/schema.ts'
import { CsvExport, SettleView, SummaryView } from './SummaryScreen.tsx'

const trip: Trip = {
  id: 't', name: '오사카', startDate: '2026-12-18', endDate: '2026-12-20', countries: ['JP'], baseCurrency: 'JPY', homeCurrency: 'KRW',
  travelers: [{ id: 'a', name: '초안' }, { id: 'b', name: '민지' }, { id: 'c', name: '준호' }], createdAt: '2026-12-01T00:00',
}
const categories: Category[] = [
  { id: 'lodging', name: '숙소', icon: '', color: '#7b61d9', isDefault: true, order: 1 },
  { id: 'food', name: '식비', icon: '', color: '#f2a93b', isDefault: true, order: 2 },
]

let seq = 0
function e(amountHome: number, paidBy: string, splitAmong: string[], patch: Partial<Expense> = {}): Expense {
  seq++
  return {
    id: `e${seq}`, tripId: 't', amount: amountHome, currency: 'KRW', amountHome, paidBy, splitAmong, categoryId: 'food', paymentMethod: 'card',
    phase: 'trip', spentAt: '2026-12-18T12:00', source: 'manual', createdAt: '2026-12-18T12:00', ...patch,
  }
}

const expenses = [
  e(300_000, 'a', ['a', 'b', 'c'], { categoryId: 'lodging', phase: 'prep', spentAt: '2026-12-01T10:00' }),
  e(90_000, 'b', ['a', 'b', 'c'], { spentAt: '2026-12-18T19:00' }),
  e(20_000, 'c', ['a', 'c'], { spentAt: '2026-12-20T09:00' }),
  e(15_000, 'b', ['b'], { spentAt: '2026-12-20T15:00' }),
]

function render(node: React.ReactElement): string {
  return renderToStaticMarkup(createElement(MemoryRouter, null, node)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}

describe('S9 화면', () => {
  it('정산은 송금 목록과 사람별 차액을 보인다', () => {
    const text = render(createElement(SettleView, { trip, expenses }))
    expect(text).toContain('민지 → , 받는 사람 초안 ₩40,000')
    expect(text).toContain('준호 → , 받는 사람 초안 ₩120,000')
    expect(text).toContain('초안 ₩160,000 받을 돈')
    expect(text).toContain('낸 돈 ₩105,000 · 부담할 돈 ₩145,000')
    expect(text).toContain('준호 ₩120,000 보낼 돈')
  })

  it('결산은 분류 비율과 일자별 막대, 단계별 합계를 보인다', () => {
    const text = render(createElement(SummaryView, { trip, expenses, categories }))
    expect(text).toContain('숙소 71% ₩300,000')
    expect(text).toContain('식비 29% ₩125,000')
    expect(text).toContain('90k 12.18')
    expect(text).toContain('– 12.19')
    expect(text).toContain('35k 12.20')
    expect(text).toContain('준비 1건 ₩300,000')
  })

  it('평균은 1인당과 여행 중 하루 평균을 손계산대로 보인다', () => {
    // 425,000 ÷ 3명 = 141,666.7 → 141,667, 여행 중 125,000 ÷ 3일 = 41,666.7 → 41,667
    const text = render(createElement(SummaryView, { trip, expenses, categories, today: '2026-12-25' }))
    expect(text).toContain('1인당 3명 ₩141,667')
    expect(text).toContain('하루 평균 · 여행 중 3일 ₩41,667')
  })

  it('여행 이틀째면 하루 평균을 이틀로 나누고, 미확정이 있으면 알린다', () => {
    const card = e(0, 'a', ['a'], { amount: 1200, currency: 'JPY', spentAt: '2026-12-19T10:00' })
    delete card.amountHome
    const more = [...expenses, card]
    const text = render(createElement(SummaryView, { trip, expenses: more, categories, today: '2026-12-19' }))
    // 12.18 의 90,000 + 12.20 의 35,000 도 단계 '여행 중'이라 들어간다: 125,000 ÷ 2 = 62,500
    expect(text).toContain('하루 평균 · 여행 중 (미확정 빼고) 2일 ₩62,500')
    expect(text).toContain('1인당 (미확정 빼고) 3명 ₩141,667')
  })

  it('혼자 가는 여행은 1인당을 숨긴다', () => {
    const solo = { ...trip, travelers: [trip.travelers[0]!] }
    const text = render(createElement(SummaryView, { trip: solo, expenses, categories, today: '2026-12-25' }))
    expect(text).not.toContain('1인당')
    expect(text).toContain('하루 평균')
  })
})

describe('S9 내보내기 (D-62)', () => {
  function html(google: boolean): string {
    return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(CsvExport, { trip, expenses, categories, scheduleItems: [], google })))
  }

  it('구글을 쓸 수 있으면 시트가 주 버튼이고 CSV 는 그 아래 작은 링크다', () => {
    const out = html(true)
    expect(out).toMatch(/class="primary-button"[^>]*>구글 시트로 열기</)
    expect(out).toMatch(/class="link-button csv-export-link"[^>]*>CSV 파일로 받기/)
    expect(out.indexOf('구글 시트로 열기')).toBeLessThan(out.indexOf('CSV 파일로 받기'))
  })

  it('구글이 없는 빌드는 CSV 를 보통 버튼으로 보인다', () => {
    const out = html(false)
    expect(out).not.toContain('구글 시트')
    expect(out).toMatch(/class="secondary-button"[^>]*>CSV 내보내기</)
    expect(out).not.toContain('csv-export-link')
  })
})
