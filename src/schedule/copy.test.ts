// 일정 복사(D-79)의 고를 날짜·처음 고른 날·복사본 모양을 고정한다
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { copyDays, copyItem, defaultCopyDates } from './copy.ts'

const trip = { startDate: '2027-01-20', endDate: '2027-01-24', prepStartDate: '2027-01-10' }
const hotel: ScheduleItem = {
  id: 'h1', tripId: 't', date: '2027-01-20', startTime: '15:00', title: '호텔 체크인', place: '고베 호텔',
  placeId: 'gp', lat: 34.69, lng: 135.19, memo: '조식 7시', order: 3,
}

describe('일정 복사 날짜', () => {
  it('여행 첫날~끝날 중 원래 날을 뺀 날을 고른다(준비 기간 빼고)', () => {
    expect(copyDays(trip, [hotel], hotel).map((d) => d.date)).toEqual(['2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24'])
  })

  it('같은 이름·장소 일정이 이미 있는 날은 표시한다', () => {
    const copied = { ...hotel, id: 'h2', date: '2027-01-21', title: ' 호텔 체크인 ' }
    const other = { ...hotel, id: 'x', date: '2027-01-22', place: '다른 호텔' }
    const days = copyDays(trip, [hotel, copied, other], hotel)
    expect(days.filter((d) => d.already).map((d) => d.date)).toEqual(['2027-01-21'])
  })

  it('날짜가 없는 여행은 고를 날이 없다', () => {
    expect(copyDays({}, [], hotel)).toEqual([])
  })

  it('처음엔 다음 날만 고른다. 다음 날에 이미 있거나 마지막 날이면 아무것도 안 고른다', () => {
    expect(defaultCopyDates(copyDays(trip, [hotel], hotel), '2027-01-20')).toEqual(['2027-01-21'])
    const copied = { ...hotel, id: 'h2', date: '2027-01-21' }
    expect(defaultCopyDates(copyDays(trip, [hotel, copied], hotel), '2027-01-20')).toEqual([])
    const last = { ...hotel, date: '2027-01-24' }
    expect(defaultCopyDates(copyDays(trip, [last], last), '2027-01-24')).toEqual([])
  })
})

describe('복사본', () => {
  it('id·날짜만 바꾸고 시간·장소·위치·메모는 그대로 둔다', () => {
    expect(copyItem(hotel, '2027-01-21', 'h2')).toEqual({ ...hotel, id: 'h2', date: '2027-01-21', order: 0 })
  })
})
