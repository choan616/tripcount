// S3 일정 탭의 날짜 칩과 일정 정렬 — 준비 기간은 칩 하나로 묶고, 기간 밖으로 밀려난 일정도 잃지 않게 따로 모은다
import type { IsoDate, ScheduleItem, Trip } from '../db/schema.ts'
import { addDays, eachDay, formatMonthDay } from '../trip/dates.ts'

export type DayTabKey = 'prep' | 'outside' | IsoDate

export interface DayTab {
  key: DayTabKey
  label: string
  /** 이 칩에 들어가는 날짜. 'outside' 는 비어 있고 항목으로 고른다 */
  dates: IsoDate[]
}

/**
 * 여행 날짜로 칩을 만든다. 날짜가 없는 여행은 빈 배열(계획 중이라 일정을 붙일 날이 없다).
 * 여행 날짜를 줄여 기간 밖으로 밀려난 일정이 있으면 '기간 밖' 칩을 덧붙인다 — 조용히 숨기지 않는다
 */
export function dayTabs(trip: Pick<Trip, 'prepStartDate' | 'startDate' | 'endDate'>, items: readonly ScheduleItem[]): DayTab[] {
  if (trip.startDate === undefined) return []
  const start = trip.startDate
  const end = trip.endDate ?? start
  const tabs: DayTab[] = []
  if (trip.prepStartDate !== undefined && trip.prepStartDate < start) {
    tabs.push({ key: 'prep', label: '준비', dates: eachDay(trip.prepStartDate, addDays(start, -1)) })
  }
  for (const date of eachDay(start, end)) tabs.push({ key: date, label: formatMonthDay(date), dates: [date] })
  const covered = new Set(tabs.flatMap((t) => t.dates))
  if (items.some((item) => !covered.has(item.date))) tabs.push({ key: 'outside', label: '기간 밖', dates: [] })
  return tabs
}

/** 칩 하나에 속한 일정. 날짜 → 순서로 정렬해 돌려준다 */
export function itemsForTab(tab: DayTab, tabs: readonly DayTab[], items: readonly ScheduleItem[]): ScheduleItem[] {
  let picked: ScheduleItem[]
  if (tab.key === 'outside') {
    const covered = new Set(tabs.flatMap((t) => t.dates))
    picked = items.filter((item) => !covered.has(item.date))
  } else {
    const dates = new Set(tab.dates)
    picked = items.filter((item) => dates.has(item.date))
  }
  return sortScheduleItems(picked)
}

/**
 * 날짜 → order. 순서는 S3 끌기로 정하고 시간은 표시만 한다(D-55).
 * order 가 같으면(동행자 기기와 맞추다 겹친 경우) 시간 → id 로 늘 같은 답을 낸다
 */
export function sortScheduleItems(items: readonly ScheduleItem[]): ScheduleItem[] {
  return [...items].sort(
    (a, b) =>
      compareCodeUnits(a.date, b.date) ||
      a.order - b.order ||
      compareCodeUnits(a.startTime ?? '~', b.startTime ?? '~') ||
      compareCodeUnits(a.id, b.id),
  )
}

// localeCompare는 '~'를 숫자보다 앞에 두므로 코드 단위로 비교한다
function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** 처음 열 칩 — 오늘이 여행 안이면 오늘, 아니면 첫 여행일(준비 칩이 아니라) */
export function initialTabKey(tabs: readonly DayTab[], today: IsoDate): DayTabKey | null {
  const todayTab = tabs.find((t) => t.key !== 'prep' && t.dates.includes(today))
  if (todayTab !== undefined) return todayTab.key
  const firstDay = tabs.find((t) => t.key !== 'prep' && t.key !== 'outside')
  return (firstDay ?? tabs[0])?.key ?? null
}

/**
 * 새 일정의 기본 날짜 — 고른 칩(없으면 처음 열 칩)이 하루짜리면 그날, 준비 칩이면 준비 마지막 날,
 * 기간 밖 칩이거나 칩이 없으면 첫 여행일. 일정 탭 아래 '일정 추가'와 + 메뉴의 '일정'이 같은 날로 연다
 */
export function newItemDate(trip: Pick<Trip, 'startDate'>, tabs: readonly DayTab[], key: string | null, today: IsoDate): IsoDate | undefined {
  const picked = tabs.find((t) => t.key === key) ?? tabs.find((t) => t.key === initialTabKey(tabs, today))
  if (picked === undefined || picked.dates.length === 0) return trip.startDate
  return picked.key === 'prep' ? picked.dates.at(-1) : picked.dates[0]
}
