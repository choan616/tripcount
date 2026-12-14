// 일정을 다른 날로 복사하기 — 호텔처럼 며칠 이어지는 일정을 날마다 다시 적지 않게 고를 날짜와 복사본을 만든다 (D-79)
import type { IsoDate, ScheduleItem, Trip } from '../db/schema.ts'
import { eachDay } from '../trip/dates.ts'

export interface CopyDay {
  date: IsoDate
  /** 그날 같은 이름·장소 일정이 이미 있다. 두 번 넣지 않게 화면이 고르지 못하게 한다 */
  already: boolean
}

function sameItem(a: Pick<ScheduleItem, 'title' | 'place'>, b: Pick<ScheduleItem, 'title' | 'place'>): boolean {
  return a.title.trim() === b.title.trim() && (a.place ?? '').trim() === (b.place ?? '').trim()
}

/**
 * 복사해 넣을 수 있는 날: 여행 첫날~마지막 날 중 원래 날짜를 뺀 날. 준비 기간은 넣지 않는다.
 * 날짜가 없는 여행은 빈 배열
 */
export function copyDays(
  trip: Pick<Trip, 'startDate' | 'endDate'>,
  items: readonly ScheduleItem[],
  source: Pick<ScheduleItem, 'id' | 'date' | 'title' | 'place'>,
): CopyDay[] {
  if (trip.startDate === undefined) return []
  return eachDay(trip.startDate, trip.endDate ?? trip.startDate)
    .filter((date) => date !== source.date)
    .map((date) => ({ date, already: items.some((i) => i.id !== source.id && i.date === date && sameItem(i, source)) }))
}

/** 처음 골라 둘 날: 원래 날짜 다음 날(호텔 이틀째). 그날이 없거나 이미 있으면 아무것도 고르지 않는다 */
export function defaultCopyDates(days: readonly CopyDay[], sourceDate: IsoDate): IsoDate[] {
  const next = days.find((d) => d.date > sourceDate)
  return next !== undefined && !next.already ? [next.date] : []
}

/**
 * 복사본 하나. 이름·시간·장소·장소 ID·위치(좌표)·메모를 그대로 두고 id·날짜만 바꾼다.
 * 순서는 넣을 때 그날 자리를 찾아 매긴다(saveScheduleItem 과 같은 규칙)
 */
export function copyItem(source: ScheduleItem, date: IsoDate, id: string): ScheduleItem {
  return { ...source, id, date, order: 0 }
}
