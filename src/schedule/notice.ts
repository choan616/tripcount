// 일행에게 보낼 '일정이 바뀌었어요' 글을 만든다 — 보내기는 사용자가 공유 창에서 직접 한다 (F-30, D-82)
import type { IsoDate, ScheduleItem } from '../db/schema.ts'
import { weekdayKo } from '../trip/dates.ts'

/** '1월 21일(수)' */
export function koreanDay(date: IsoDate): string {
  return `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일(${weekdayKo(date)})`
}

function timeText(item: Pick<ScheduleItem, 'startTime' | 'endTime'>): string {
  if (item.startTime !== undefined && item.endTime !== undefined) return `${item.startTime}–${item.endTime}`
  if (item.startTime !== undefined) return item.startTime
  if (item.endTime !== undefined) return `~${item.endTime}`
  return ''
}

/**
 * 한 칩(하루, 또는 준비 기간·기간 밖 묶음)의 일정을 화면 순서 그대로 번호를 매겨 적는다.
 * 메모는 넣지 않는다(예약 번호 같은 사적인 글이 섞이기 쉽다). 필요하면 보내기 전 글 칸에서 더한다
 */
export function scheduleNotice(opts: {
  tripName: string
  /** 하루면 그날, 여러 날 묶음이면 묶음 이름('준비 기간') */
  dayLabel: string
  items: readonly Pick<ScheduleItem, 'date' | 'startTime' | 'endTime' | 'title' | 'place'>[]
  /** 여러 날 묶음이면 줄마다 날짜를 붙인다 */
  showDate: boolean
}): string {
  const head = `[${opts.tripName.trim()}] ${opts.dayLabel} 일정이 바뀌었어요.`
  if (opts.items.length === 0) return `${head}\n\n이날 일정은 모두 뺐어요.`
  const lines = opts.items.map((item, i) => {
    const parts = [opts.showDate ? koreanDay(item.date) : '', timeText(item), item.title.trim()].filter((p) => p !== '')
    const place = item.place?.trim()
    const placeText = place !== undefined && place !== '' && place !== item.title.trim() ? ` · ${place}` : ''
    return `${i + 1}. ${parts.join(' ')}${placeText}`
  })
  return `${head}\n\n${lines.join('\n')}`
}
