// S3 날짜 칩·정렬 고정 — 준비 칩, 기간 밖 칩, 시간 없는 일정의 자리, 처음 열 칩
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { dayTabs, initialTabKey, itemsForTab, newItemDate, sortScheduleItems } from './days.ts'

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
  it('날짜 → order 만 본다. 시간은 순서를 정하지 않는다 (D-55)', () => {
    const items = [item('b', '2026-12-18', '09:00', 1), item('next-day', '2026-12-19', '08:00', 0), item('a', '2026-12-18', '10:00', 0), item('c', '2026-12-18', undefined, 2)]
    expect(sortScheduleItems(items).map((i) => i.id)).toEqual(['a', 'b', 'c', 'next-day'])
  })
  it('order 가 겹치면 시간 → id 로 늘 같은 답', () => {
    const items = [item('z', '2026-12-18', undefined, 0), item('y', '2026-12-18', '11:00', 0), item('x', '2026-12-18', undefined, 0)]
    expect(sortScheduleItems(items).map((i) => i.id)).toEqual(['y', 'x', 'z'])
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

describe('newItemDate', () => {
  const trip = { prepStartDate: '2026-12-10', startDate: '2026-12-18', endDate: '2026-12-20' }
  const tabs = dayTabs(trip, [{ id: 'x', tripId: 't', date: '2027-01-05', title: '밀려난 일정', order: 0 }])
  it('고른 날짜 칩이면 그날', () => {
    expect(newItemDate(trip, tabs, '2026-12-19', '2026-12-01')).toBe('2026-12-19')
  })
  it('준비 칩이면 준비 마지막 날, 기간 밖 칩이면 첫 여행일', () => {
    expect(newItemDate(trip, tabs, 'prep', '2026-12-01')).toBe('2026-12-17')
    expect(newItemDate(trip, tabs, 'outside', '2026-12-01')).toBe('2026-12-18')
  })
  it('고른 칩이 없으면 처음 열 칩(오늘이 여행 안이면 오늘)', () => {
    expect(newItemDate(trip, tabs, null, '2026-12-20')).toBe('2026-12-20')
    expect(newItemDate(trip, tabs, 'nope', '2026-12-01')).toBe('2026-12-18')
  })
  it('날짜 없는 여행이면 undefined', () => {
    expect(newItemDate({}, [], null, '2026-12-01')).toBeUndefined()
  })
})
