// 'YYYY-MM-DD' 날짜 계산과 여행 상태 판정 — 시간대 없이 달력 날짜로만 센다
import type { IsoDate, Trip } from '../db/schema.ts'

const DAY_MS = 86_400_000
const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'] as const

/** 기기 현지 시각 기준 오늘. 여행지에서 열면 여행지 날짜가 된다 */
export function todayIso(now: Date = new Date()): IsoDate {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  return toUtc(text).toISOString().slice(0, 10) === text
}

function toUtc(date: IsoDate): Date {
  return new Date(`${date}T00:00:00Z`)
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(toUtc(date).getTime() + days * DAY_MS).toISOString().slice(0, 10)
}

/** b − a 일수 */
export function diffDays(a: IsoDate, b: IsoDate): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / DAY_MS)
}

/** start 부터 end 까지(둘 다 포함). 거꾸로면 빈 배열, 길어도 400일에서 자른다 — 잘못 친 연도로 화면이 멈추지 않게 */
export function eachDay(start: IsoDate, end: IsoDate): IsoDate[] {
  const out: IsoDate[] = []
  const n = Math.min(diffDays(start, end), 399)
  for (let i = 0; i <= n; i++) out.push(addDays(start, i))
  return out
}

/** '12.18' */
export function formatMonthDay(date: IsoDate): string {
  return `${date.slice(5, 7)}.${date.slice(8, 10)}`
}

/** '목' */
export function weekdayKo(date: IsoDate): string {
  return WEEKDAY_KO[toUtc(date).getUTCDay()]!
}

/** '12.18 – 12.21', 날짜가 없으면 '날짜 미정' */
export function formatTripRange(trip: Pick<Trip, 'startDate' | 'endDate'>): string {
  if (trip.startDate === undefined) return '날짜 미정'
  const end = trip.endDate ?? trip.startDate
  return end === trip.startDate
    ? formatMonthDay(trip.startDate)
    : `${formatMonthDay(trip.startDate)} – ${formatMonthDay(end)}`
}

export type TripStatus = 'planning' | 'upcoming' | 'ongoing' | 'past'

/** 날짜가 없으면 계획 중(F-01), 오늘이 기간 안이면 진행 중(F-02) */
export function tripStatus(trip: Pick<Trip, 'startDate' | 'endDate'>, today: IsoDate): TripStatus {
  if (trip.startDate === undefined) return 'planning'
  const end = trip.endDate ?? trip.startDate
  if (today < trip.startDate) return 'upcoming'
  if (today > end) return 'past'
  return 'ongoing'
}

/** 여행 며칠째인지(첫날 1). 기간 밖이면 null */
export function dayOfTrip(trip: Pick<Trip, 'startDate' | 'endDate'>, date: IsoDate): number | null {
  if (tripStatus(trip, date) !== 'ongoing') return null
  return diffDays(trip.startDate!, date) + 1
}

/** 'N박 M일' 대신 시안처럼 '4일'. 날짜가 없으면 null */
export function tripLengthDays(trip: Pick<Trip, 'startDate' | 'endDate'>): number | null {
  if (trip.startDate === undefined) return null
  return diffDays(trip.startDate, trip.endDate ?? trip.startDate) + 1
}

/** 지금 기기 시각 '2026-12-23T09:40' — 찜한 장소 createdAt 에 쓴다 */
export function nowLocal(): string {
  const d = new Date()
  const pad = (v: number): string => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
