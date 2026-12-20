// 밀 때 옆에 붙어 따라오는 앞뒤 날 내용(D-92)이 그날 제목·일정·지도 자리를 그리고, 누를 수 없게 그려지는지 서버 렌더로 확인한다
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { dayTabs } from '../schedule/days.ts'
import { DayPeek } from './ScheduleScreen.tsx'

const trip = { id: 't1', startDate: '2027-01-20', endDate: '2027-01-22', homeCurrency: 'KRW' } as const
const items: ScheduleItem[] = [
  { id: 'a', tripId: 't1', date: '2027-01-21', title: '하버랜드', lat: 34.68, lng: 135.18, order: 0 },
  { id: 'b', tripId: 't1', date: '2027-01-21', title: '스테이크랜드', order: 1 },
]
const tabs = dayTabs(trip, items)

function render(key: string, mapOpen = true): string {
  const tab = tabs.find((t) => t.key === key)!
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(DayPeek, { side: 'next', tab, tabs, items, expenses: [], categories: new Map(), trip, mapOpen })),
  )
}

describe('옆 날 내용', () => {
  it('그날 제목과 일정을 그리고 누를 수 없게 둔다', () => {
    const html = render('2027-01-21')
    expect(html).toContain('01.21')
    expect(html).toContain('Day 2')
    expect(html).toContain('하버랜드')
    expect(html).toContain('스테이크랜드')
    expect(html).toContain('inert')
    expect(html).toContain('aria-hidden="true"')
  })
  it('지도를 펴 둔 기기면 같은 크기 빈 지도 상자를 둔다', () => {
    expect(render('2027-01-21')).toContain('day-map-box')
    expect(render('2027-01-21', false)).not.toContain('day-map-box')
  })
  it('일정 없는 날은 빈 안내', () => {
    expect(render('2027-01-22')).toContain('이날 일정이 없어요')
  })
  it('제목 양옆에 화살표 자리를 진짜 화면과 같게 두고, 누를 수 없는 모양으로 그린다(D-124)', () => {
    const html = render('2027-01-21')
    expect(html.match(/class="day-step"/g)).toHaveLength(2)
    expect(html).not.toMatch(/<button[^>]*day-step/)
  })
  it('첫날은 앞날 화살표 자리만 비워 둔다', () => {
    const html = render('2027-01-20')
    expect(html.match(/data-empty="true"/g)).toHaveLength(1)
    expect(html.indexOf('data-empty')).toBeLessThan(html.indexOf('day-title'))
  })
})
