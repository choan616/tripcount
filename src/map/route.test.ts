// 하루 지도 점 고르기 고정 — 좌표 있는 일정만 화면 순서대로 번호, 경계 상자
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { boundsOf, countryView, mapStops } from './route.ts'

const item = (id: string, order: number, coords?: [number, number]): ScheduleItem => ({
  id,
  tripId: 't',
  date: '2027-01-20',
  title: `일정 ${id}`,
  order,
  ...(coords === undefined ? {} : { lat: coords[0], lng: coords[1] }),
})

describe('mapStops', () => {
  it('받은 순서를 지키고 좌표 없는 일정은 건너뛰며 번호를 1부터 매긴다', () => {
    // 일부러 order 와 다른 배열 순서 — 화면 순서는 부르는 쪽이 정한다
    const { stops, missing } = mapStops([item('c', 2, [34.7, 135.2]), item('a', 0), item('b', 1, [34.68, 135.18])])
    expect(stops.map((s) => [s.id, s.number])).toEqual([
      ['c', 1],
      ['b', 2],
    ])
    expect(missing.map((m) => m.id)).toEqual(['a'])
  })
  it('한쪽 좌표만 있거나 범위를 벗어난 좌표는 위치 없음으로 본다', () => {
    const half: ScheduleItem = { ...item('h', 0), lat: 34 }
    const bad = item('x', 1, [200, 10])
    expect(mapStops([half, bad]).stops).toEqual([])
  })
})

describe('boundsOf', () => {
  it('서남·동북 모서리, 점이 없으면 null', () => {
    expect(boundsOf([])).toBeNull()
    expect(
      boundsOf([
        { lat: 34.7, lng: 135.2 },
        { lat: 34.6, lng: 135.3 },
      ]),
    ).toEqual([
      [135.2, 34.6],
      [135.3, 34.7],
    ])
  })
})

describe('countryView', () => {
  it('목록에 있는 첫 나라의 중심', () => {
    expect(countryView(['zz', 'jp'])?.center).toEqual([137.5, 36.5])
    expect(countryView([])).toBeNull()
  })
})
