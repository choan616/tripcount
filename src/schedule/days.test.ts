// S3 날짜 칩·정렬 고정 — 준비 칩, 기간 밖 칩, 시간 없는 일정의 자리, 처음 열 칩
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { dayTabs, initialTabKey, itemsForTab, nextOrder, sortScheduleItems } from './days.ts'

function item(id: string, date: string, startTime?: string, order = 0): ScheduleItem {
  return { id, tripId: 't1', date, title: id, order, ...(startTime !== undefined && { startTime }) }
}

const trip = { prepStartDate: '2026-11-20', startDate: '2026-12-18', endDate: '2026-12-21' }

describe('dayTabs', () => {
  it('준비 칩 하나 + 여행일마다 칩', () => {
    const tabs = dayTabs(trip, [])
    expect(tabs.map((t) => t.label)).toEqual(['준비', '12.18', '12.19', '12.20', '12.21'])
    expect(tabs[0]!.dates[0]).toBe('2026-11-20')
    expect(tabs[0]!.dates.at(-1)).toBe('2026-12-17')
  })
  it('준비 시작일이 없거나 출발일과 같으면 준비 칩이 없다', () => {
    expect(dayTabs({ startDate: '2026-12-18', endDate: '2026-12-18' }, []).map((t) => t.key)).toEqual(['2026-12-18'])
  })
  it('날짜 없는 여행은 칩이 없다', () => {
    expect(dayTabs({}, [item('a', '2026-12-18')])).toEqual([])
  })
  it('기간 밖으로 밀려난 일정이 있으면 기간 밖 칩을 붙이고 그 일정을 담는다', () => {
    const items = [item('in', '2026-12-19'), item('out', '2026-12-25')]
    const tabs = dayTabs(trip, items)
    const outside = tabs.at(-1)!
    expect(outside.key).toBe('outside')
    expect(itemsForTab(outside, tabs, items).map((i) => i.id)).toEqual(['out'])
  })
})

describe('정렬과 순서', () => {
  it('시간순, 시간 없는 일정은 그날 끝에 등록 순', () => {
    const items = [item('notime2', '2026-12-18', undefined, 3), item('late', '2026-12-18', '15:00'), item('notime1', '2026-12-18', undefined, 1), item('early', '2026-12-18', '09:30')]
    expect(sortScheduleItems(items).map((i) => i.id)).toEqual(['early', 'late', 'notime1', 'notime2'])
  })
  it('같은 날 다음 order', () => {
    const items = [item('a', '2026-12-18', undefined, 0), item('b', '2026-12-18', undefined, 4), item('c', '2026-12-19', undefined, 9)]
    expect(nextOrder(items, '2026-12-18')).toBe(5)
    expect(nextOrder(items, '2026-12-18', 'b')).toBe(1)
    expect(nextOrder(items, '2026-12-20')).toBe(0)
  })
})

describe('initialTabKey', () => {
  const tabs = dayTabs(trip, [])
  it('오늘이 여행 안이면 오늘', () => {
    expect(initialTabKey(tabs, '2026-12-20')).toBe('2026-12-20')
  })
  it('준비 기간이거나 여행 밖이면 첫 여행일', () => {
    expect(initialTabKey(tabs, '2026-12-01')).toBe('2026-12-18')
    expect(initialTabKey(tabs, '2027-01-01')).toBe('2026-12-18')
  })
  it('칩이 없으면 null', () => {
    expect(initialTabKey([], '2026-12-01')).toBeNull()
  })
})
