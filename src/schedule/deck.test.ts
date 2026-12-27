// 가로 일정 카드(D-153)의 카드 줄과 처음 펼칠 카드 — 여행일만 날짜·화면 순서대로, 오늘이면 지금·다음 일정부터
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { dayTabs } from './days.ts'
import { deckCards, startCard } from './deck.ts'

const trip = { prepStartDate: '2027-01-10', startDate: '2027-01-20', endDate: '2027-01-22' }
const item = (id: string, date: string, order: number, patch: Partial<ScheduleItem> = {}): ScheduleItem => ({ id, tripId: 't1', date, title: id, order, ...patch })
const items = [
  item('짐싸기', '2027-01-15', 0),
  item('도착', '2027-01-20', 0, { startTime: '14:00', lat: 34.63, lng: 135.22 }),
  item('저녁', '2027-01-20', 2, { startTime: '18:00', endTime: '20:00', lat: 34.68, lng: 135.18 }),
  item('산책', '2027-01-20', 1, { startTime: '16:00', endTime: '17:00' }),
  item('출발', '2027-01-22', 0, { startTime: '09:30' }),
  item('밀려난 일정', '2027-02-01', 0),
]
const cards = deckCards(dayTabs(trip, items), items)
const ids = (n: number): string => cards[n]!.item.id

describe('deckCards', () => {
  it('준비·기간 밖은 빼고 날짜와 화면 순서대로 잇는다. 핀 번호는 하루 지도와 같다', () => {
    expect(cards.map((c) => [c.item.id, c.pin, c.indexInDay, c.dayCount])).toEqual([
      ['도착', 1, 0, 3],
      ['산책', undefined, 1, 3],
      ['저녁', 2, 2, 3],
      ['출발', undefined, 0, 1],
    ])
  })
})

describe('startCard', () => {
  it('오늘이 아닌 날은 그날 첫 일정, 빈 날은 그 뒤 첫 일정, 뒤에 없으면 마지막', () => {
    expect(ids(startCard(cards, '2027-01-20', '2026-12-27', '17:30'))).toBe('도착')
    expect(ids(startCard(cards, '2027-01-21', '2026-12-27', '09:00'))).toBe('출발')
    expect(ids(startCard(cards, '2027-01-23', '2026-12-27', '09:00'))).toBe('출발')
  })
  it('오늘이면 지금 하고 있거나 다음에 갈 일정', () => {
    const at = (now: string): string => ids(startCard(cards, '2027-01-20', '2027-01-20', now))
    expect(at('09:00')).toBe('도착')
    expect(at('15:59')).toBe('도착') // 끝 시간이 없으면 다음 일정 시작 전까지
    expect(at('16:30')).toBe('산책')
    expect(at('17:30')).toBe('저녁')
    expect(at('23:00')).toBe('저녁')
  })
})
