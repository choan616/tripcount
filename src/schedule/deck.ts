// 가로 일정 카드(D-153)에 넣을 카드 줄과 처음 펼칠 카드 — 여행일의 일정을 날짜·화면 순서대로 잇는다. 준비 기간·기간 밖 일정은 넣지 않는다
import type { ClockTime, IsoDate, ScheduleItem } from '../db/schema.ts'
import { mapStops } from '../map/route.ts'
import { itemsForTab, type DayTab } from './days.ts'

export interface DeckCard {
  item: ScheduleItem
  /** 그날 하루 지도의 핀 번호와 같다. 위치가 없으면 undefined */
  pin: number | undefined
  /** 그날 몇 번째인지(0부터)와 그날 일정 수 */
  indexInDay: number
  dayCount: number
}

export function deckCards(tabs: readonly DayTab[], items: readonly ScheduleItem[]): DeckCard[] {
  return tabs
    .filter((t) => t.key !== 'prep' && t.key !== 'outside')
    .flatMap((tab) => {
      const day = itemsForTab(tab, tabs, items)
      const pins = new Map(mapStops(day).stops.map((s) => [s.id, s.number] as const))
      return day.map((item, i) => ({ item, pin: pins.get(item.id), indexInDay: i, dayCount: day.length }))
    })
}

/**
 * 처음 펼칠 카드. 오늘을 보고 있으면 지금 하고 있거나 다음에 갈 일정(끝 시간, 없으면 다음 일정 시작 전까지를 하고 있는 것으로 본다),
 * 오늘 일정이 다 지났으면 오늘 마지막 일정. 다른 날을 보고 있으면 그날 첫 일정, 그날이 비었으면 그 뒤 첫 일정
 */
export function startCard(cards: readonly DeckCard[], viewing: IsoDate | null, today: IsoDate, now: ClockTime): number {
  if (viewing === null) return 0
  const first = cards.findIndex((c) => c.item.date >= viewing)
  if (first < 0) return Math.max(0, cards.length - 1)
  if (viewing !== today || cards[first]!.item.date !== today) return first
  const last = first + cards[first]!.dayCount - 1
  for (let i = first; i <= last; i++) {
    const { item } = cards[i]!
    const until = item.endTime ?? (i < last ? cards[i + 1]!.item.startTime : undefined)
    if (until !== undefined ? until > now : item.startTime !== undefined && item.startTime > now) return i
  }
  return last
}
