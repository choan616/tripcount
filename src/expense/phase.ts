// 지출 단계(준비 / 여행 중 / 귀국 후)를 지출 날짜와 여행 날짜로 정한다 (F-06)
import type { ExpensePhase, IsoDate, Trip } from '../db/schema.ts'

/** 날짜 없는 '계획 중' 여행의 지출은 전부 준비다 — 아직 떠나지 않았다 */
export function phaseFor(trip: Pick<Trip, 'startDate' | 'endDate'>, date: IsoDate): ExpensePhase {
  if (trip.startDate === undefined || date < trip.startDate) return 'prep'
  if (date > (trip.endDate ?? trip.startDate)) return 'after'
  return 'trip'
}

export const PHASE_LABEL: Readonly<Record<ExpensePhase, string>> = { prep: '준비', trip: '여행 중', after: '귀국 후' }
