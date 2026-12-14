// 이 여행에서 쓴 위치 목록(D-80)의 묶기·순서·이름을 고정한다
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { knownPlaces } from './copy.ts'

function item(id: string, date: string, title: string, extra: Partial<ScheduleItem> = {}): ScheduleItem {
  return { id, tripId: 't', date, title, order: 0, ...extra }
}

const hotel = { place: '고베 호텔', lat: 34.69, lng: 135.19 }

describe('이 여행에서 쓴 위치', () => {
  it('같은 좌표는 하나로 묶고 위치 없는 일정과 편집 중인 일정은 뺀다', () => {
    const items = [
      item('a', '2027-01-20', '호텔 체크인', hotel),
      item('b', '2027-01-21', '호텔로 돌아가기', { ...hotel, place: '' }),
      item('c', '2027-01-21', '점심'),
      item('d', '2027-01-21', '기타노', { lat: 34.70, lng: 135.19 }),
    ]
    const list = knownPlaces(items, 'd', '2027-01-22')
    expect(list.map((p) => p.name)).toEqual(['호텔로 돌아가기'])
  })

  it('기준 날 앞의 가까운 날부터, 그다음 뒷날을 보이고 장소가 없으면 일정 이름을 쓴다', () => {
    const items = [
      item('a', '2027-01-20', '호텔 체크인', hotel),
      item('b', '2027-01-21', '하버랜드', { lat: 34.68, lng: 135.18 }),
      item('c', '2027-01-23', '공항', { place: '간사이 공항', lat: 34.43, lng: 135.23 }),
    ]
    const list = knownPlaces(items, null, '2027-01-22')
    expect(list.map((p) => [p.name, p.date])).toEqual([
      ['하버랜드', '2027-01-21'],
      ['고베 호텔', '2027-01-20'],
      ['간사이 공항', '2027-01-23'],
    ])
    expect(list[1]).toMatchObject({ place: '고베 호텔', coords: { lat: 34.69, lng: 135.19 }, title: '호텔 체크인' })
    expect(list[0]!.place).toBeUndefined()
  })
})
