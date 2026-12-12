// 여행 하나의 지출을 CSV 로 만든다 — 열은 PRD 시트 연동 지출원장과 같게 두고, 엑셀 한글을 위해 UTF-8 BOM 을 붙인다 (F-16)
import type { Category, Expense, ScheduleItem, Trip } from '../db/schema.ts'
import { PHASE_LABEL } from '../expense/phase.ts'
import { minorToInput } from '../money.ts'
import { METHOD_LABEL } from '../summary/summary.ts'

/** 엑셀이 BOM 이 없으면 UTF-8 을 시스템 인코딩(한국어 윈도는 CP949)으로 읽어 한글이 깨진다 */
export const CSV_BOM = '﻿'

/** F-20 시트 연동도 이 순서를 쓴다 */
export const CSV_HEADERS = [
  'id', '날짜', '시간', '여행', '단계', '분류', '일정', '가게명', '원래 금액', '통화', '환율', '원화 금액',
  '결제수단', '낸 사람', '나눌 사람', '정산 제외', '메모',
] as const

/** 쉼표·따옴표·줄바꿈이 있으면 따옴표로 감싸고 안의 따옴표는 두 번 쓴다(RFC 4180) */
export function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export interface CsvInput {
  trip: Trip
  expenses: readonly Expense[]
  categories: readonly Category[]
  scheduleItems: readonly ScheduleItem[]
}

/** BOM 없는 CSV 본문. 줄 끝은 CRLF. 금액은 최소 단위가 아니라 표시 단위(쉼표 없음), 원화 미확정은 빈칸 */
export function buildExpenseCsv({ trip, expenses, categories, scheduleItems }: CsvInput): string {
  const categoryName = new Map(categories.map((c) => [c.id, c.name] as const))
  const scheduleTitle = new Map(scheduleItems.map((s) => [s.id, s.title] as const))
  const person = new Map(trip.travelers.map((t) => [t.id, t.name] as const))
  const name = (id: string): string => person.get(id) ?? id
  const sorted = [...expenses].sort((a, b) => a.spentAt.localeCompare(b.spentAt) || a.createdAt.localeCompare(b.createdAt))

  const rows = sorted.map((e) => [
    e.id,
    e.spentAt.slice(0, 10),
    e.spentAt.slice(11, 16),
    trip.name,
    PHASE_LABEL[e.phase],
    categoryName.get(e.categoryId) ?? e.categoryId,
    e.scheduleItemId === undefined ? '' : (scheduleTitle.get(e.scheduleItemId) ?? ''),
    e.merchant ?? '',
    minorToInput(e.amount, e.currency),
    e.currency,
    e.rateToHome === undefined ? '' : String(e.rateToHome),
    e.amountHome === undefined ? '' : minorToInput(e.amountHome, trip.homeCurrency),
    METHOD_LABEL[e.paymentMethod],
    name(e.paidBy),
    e.splitAmong.map(name).join(', '),
    e.excludeFromSettlement === true ? '예' : '',
    e.memo ?? '',
  ])
  return [CSV_HEADERS, ...rows].map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n'
}

/** `tripcount-<여행 이름>-<날짜>.csv`. 파일 이름에 못 쓰는 글자는 _ 로 바꾼다 */
export function csvFileName(tripName: string, date: string): string {
  const safe = tripName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60)
  return `tripcount-${safe === '' ? '여행' : safe}-${date}.csv`
}

/** 구글 시트 이름 — CSV 파일 이름에서 .csv 만 뺀다 */
export function sheetName(tripName: string, date: string): string {
  return csvFileName(tripName, date).replace(/\.csv$/, '')
}
