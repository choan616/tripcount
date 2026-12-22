// 밀 때 옆에 붙어 따라오는 앞뒤 날 내용(D-92)이 그날 일정·지도 자리를 그리고, 누를 수 없게 그려지는지 서버 렌더로 확인한다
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

function render(key: string, list: ScheduleItem[] = items): string {
  const tab = tabs.find((t) => t.key === key)!
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(DayPeek, { side: 'next', tab, tabs, items: list, expenses: [], categories: new Map(), trip })),
  )
}

describe('옆 날 내용', () => {
  it('그날 일정을 그리고 누를 수 없게 둔다. 날짜 제목·화살표·안내 글은 없다(D-137)', () => {
    const html = render('2027-01-21')
    expect(html).toContain('하버랜드')
    expect(html).toContain('스테이크랜드')
    expect(html).toContain('inert')
    expect(html).toContain('aria-hidden="true"')
    expect(html).not.toContain('day-title')
    expect(html).not.toContain('day-step')
    expect(html).not.toContain('timeline-hint')
  })
  it('위치 있는 일정이 있으면 토글 없이 같은 크기 빈 지도 상자를 둔다(D-137)', () => {
    const html = render('2027-01-21')
    expect(html).toContain('day-map-box')
    expect(html).not.toContain('day-map-toggle')
    expect(html).not.toContain('동선 열기')
  })
  it('위치 있는 일정이 없는 날은 지도를 그리지 않는다', () => {
    expect(render('2027-01-21', items.map(({ lat: _lat, lng: _lng, ...rest }) => rest))).not.toContain('day-map')
  })
  it('일정 없는 날은 빈 안내', () => {
    expect(render('2027-01-22')).toContain('이날 일정이 없어요')
  })
})
