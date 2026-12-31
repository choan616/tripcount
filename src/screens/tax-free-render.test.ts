// 면세 칸·확인 목록·안내 줄 렌더 테스트 — 켜기 전후 칸, 제안 글, 여권별 남은 일, 마지막 날 안내 조건
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { TaxFreeExpense } from '../expense/taxFree.ts'
import { TaxFreeFields } from './TaxFreeFields.tsx'
import { TaxFreeLink } from './TaxFreeLink.tsx'
import { PassportSection } from './TaxFreeScreen.tsx'

const travelers = [{ id: 'a', name: '초안' }, { id: 'b', name: '민지' }]
const html = (node: React.ReactElement): string => renderToStaticMarkup(createElement(MemoryRouter, null, node))
const text = (node: React.ReactElement): string => html(node).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const e = (id: string, patch: Partial<TaxFreeExpense['taxFree']> = {}): TaxFreeExpense => ({
  id, tripId: 't', amount: 5500, currency: 'JPY', paidBy: 'a', splitAmong: ['a'], categoryId: 'shopping', paymentMethod: 'card', phase: 'trip',
  spentAt: '2027-01-23T16:00', source: 'ocr', createdAt: '2027-01-23T16:00', merchant: id, taxFree: { passport: 'a', ...patch },
})
const noop = (): void => undefined

describe('면세 화면', () => {
  it('켜기 전에는 제안 글만, 켜면 여권 주인과 환급 등록을 보인다', () => {
    const off = text(createElement(TaxFreeFields, { value: null, travelers, defaultPassport: 'a', suggested: true, onChange: noop }))
    expect(off).toContain('영수증에 면세라는 글이 있어요')
    expect(off).not.toContain('민지 여권')
    const on = text(createElement(TaxFreeFields, { value: { passport: 'b', registered: false }, travelers, defaultPassport: 'a', onChange: noop }))
    expect(on).toContain('초안 여권 민지 여권')
    expect(on).toContain('환급 등록했어요')
  })

  it('혼자 가는 여행은 여권 주인을 묻지 않는다', () => {
    expect(text(createElement(TaxFreeFields, { value: { passport: 'a', registered: false }, travelers: travelers.slice(0, 1), defaultPassport: 'a', onChange: noop }))).not.toContain('초안 여권')
  })

  it('여권별 목록은 환급 등록이 남은 줄과 모두 확인함을 보인다', () => {
    const node = createElement(PassportSection, { group: { traveler: travelers[0]!, expenses: [e('약국'), e('백화점', { registered: true })] }, categories: new Map(), tripId: 't', photo: () => null, onCheck: noop })
    const t = text(node)
    expect(t).toContain('초안 여권 2건 모두 확인함')
    expect(t).toContain('약국 01.23 토 · ¥5,500 환급 등록이 남았어요')
    expect(t.match(/환급 등록이 남았어요/g)).toHaveLength(1)
  })

  it('일정 탭 줄은 남은 것이 있을 때만, 지출 탭 줄은 끝난 뒤에도 보인다', () => {
    const link = (expenses: TaxFreeExpense[], pendingOnly: boolean): string => text(createElement(TaxFreeLink, { tripId: 't', expenses, pendingOnly }))
    expect(link([e('a'), e('b', { checked: true })], true)).toContain('가방 부치기 전에 면세 1건 세관 확인')
    expect(link([e('b', { checked: true })], true)).toBe('')
    expect(link([e('b', { checked: true })], false)).toContain('면세 1건 세관 확인을 마쳤어요')
    expect(link([], false)).toBe('')
  })
})
