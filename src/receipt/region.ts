// 영역 지정(S8)으로 다시 읽은 한 줄을 필드 값으로 — 금액은 가장 큰 숫자, 날짜는 팩 표기, 가게명은 글자 사이 공백을 지운 줄 (F-24)
import { minorToInput } from '../money.ts'
import type { LocalePack } from '../ocr/locale/index.ts'
import { amountTokens, findDates, findMerchant, findTime } from '../ocr/parse.ts'

export type RegionField = 'amount' | 'date' | 'merchant'

export const REGION_FIELD_LABEL: Readonly<Record<RegionField, string>> = { amount: '합계 금액', date: '날짜·시간', merchant: '가게' }

export interface RegionValue {
  /** 미리보기에 보여 줄 값 */
  display: string
  patch: { amount?: string; date?: string; time?: string; merchant?: string }
}

/** 못 읽으면 null — 화면이 '다시 그려 주세요'를 보인다 */
export function readRegionValue(field: RegionField, text: string, currency: string, pack: LocalePack): RegionValue | null {
  const line = text.trim()
  if (line === '') return null
  if (field === 'amount') {
    const best = amountTokens(line, currency).sort((a, b) => b.amount - a.amount)[0]
    if (best === undefined) return null
    const amount = minorToInput(best.amount, currency)
    return { display: amount, patch: { amount } }
  }
  if (field === 'date') {
    const date = findDates([line], pack)[0]?.value
    const time = findTime([line], 0)
    if (date === undefined && time === null) return null
    const patch: RegionValue['patch'] = {}
    if (date !== undefined) patch.date = date
    if (time !== null) patch.time = time
    return { display: [date, time].filter((v) => v != null).join(' '), patch }
  }
  const merchant = findMerchant([line]) ?? line.slice(0, 60)
  return { display: merchant, patch: { merchant } }
}
