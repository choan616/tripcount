// S4 일정 편집 폼의 값 검사와 ScheduleItem 조립 — 화면과 떼어 테스트로 고정한다 (F-03)
import type { ScheduleItem } from '../db/schema.ts'
import type { LatLng } from '../map/nominatim.ts'
import { hasCoords } from '../map/route.ts'
import { isIsoDate } from '../trip/dates.ts'

export interface ScheduleForm {
  date: string
  startTime: string
  endTime: string
  title: string
  place: string
  /** 교통편·알아 둘 것(D-153) — 가로 카드에 따로 보인다 */
  transit: string
  tips: string
  memo: string
  /** '위치 찾기'나 지도에서 고른 좌표(v1-2). 없으면 null */
  coords: LatLng | null
}

export type ScheduleFormErrors = Partial<Record<keyof ScheduleForm, string>>

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/

export function itemToForm(item: ScheduleItem): ScheduleForm {
  return {
    date: item.date,
    startTime: item.startTime ?? '',
    endTime: item.endTime ?? '',
    title: item.title,
    place: item.place ?? '',
    transit: item.transit ?? '',
    tips: item.tips ?? '',
    memo: item.memo ?? '',
    coords: hasCoords(item) ? { lat: item.lat!, lng: item.lng! } : null,
  }
}

/**
 * 종료 시간만 있는 일정은 받지 않는다 — 영수증 시각을 일정에 붙일 때(F-04) 시작이 기준이다.
 * 자정을 넘기는 일정(23:00–01:00)은 지금은 받지 않고 그날 23:59 까지로 적게 한다
 */
export function validateScheduleForm(form: ScheduleForm): ScheduleFormErrors {
  const errors: ScheduleFormErrors = {}
  if (form.title.trim() === '') errors.title = '일정 이름을 적어 주세요'
  if (!isIsoDate(form.date)) errors.date = '날짜를 골라 주세요'
  if (form.startTime !== '' && !CLOCK.test(form.startTime)) errors.startTime = '시간 형식이 맞지 않아요'
  if (form.endTime !== '' && !CLOCK.test(form.endTime)) errors.endTime = '시간 형식이 맞지 않아요'
  if (errors.startTime === undefined && errors.endTime === undefined) {
    if (form.endTime !== '' && form.startTime === '') errors.startTime = '시작 시간을 먼저 정해 주세요'
    else if (form.endTime !== '' && form.endTime < form.startTime) errors.endTime = '끝나는 시간이 시작보다 앞이에요'
  }
  return errors
}

/**
 * 시간 칸 옆 지우기(×). 시작을 지우면 끝도 지운다 — 끝만 있는 일정은 받지 않는다(validateScheduleForm).
 * 아이폰 시간 고르기 창에는 칸을 비우는 길이 없어 버튼으로 둔다 (D-89)
 */
export function clearTime(form: ScheduleForm, key: 'startTime' | 'endTime'): ScheduleForm {
  return key === 'startTime' ? { ...form, startTime: '', endTime: '' } : { ...form, endTime: '' }
}

/**
 * 비운 칸은 키째 뺀다. 좌표는 폼에 보이는 값을 그대로 쓴다 — 사용자가 위치 줄을 보고 고치거나 지운다 (D-56).
 * 구글 장소 ID(F-28)는 편집 전 값을 두되, 장소 이름이 바뀌면 버린다 — 다른 곳을 가리키게 된다
 */
export function formToItem(form: ScheduleForm, base: Pick<ScheduleItem, 'id' | 'tripId' | 'order'>, existing?: ScheduleItem): ScheduleItem {
  const item: ScheduleItem = { ...base, date: form.date, title: form.title.trim() }
  if (form.startTime !== '') item.startTime = form.startTime
  if (form.endTime !== '') item.endTime = form.endTime
  const place = form.place.trim()
  if (place !== '') item.place = place
  const transit = form.transit.trim()
  if (transit !== '') item.transit = transit
  const tips = form.tips.trim()
  if (tips !== '') item.tips = tips
  const memo = form.memo.trim()
  if (memo !== '') item.memo = memo
  if (existing !== undefined && existing.place === item.place && existing.placeId !== undefined) item.placeId = existing.placeId
  if (form.coords !== null) {
    item.lat = form.coords.lat
    item.lng = form.coords.lng
  }
  return item
}
