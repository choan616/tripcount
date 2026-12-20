// 하루 지도 점 고르기 고정 — 좌표 있는 일정만 화면 순서대로 번호, 경계 상자
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { areaView, boundsOf, countryView, mapStops, searchArea, tripPoints } from './route.ts'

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

describe('tripPoints', () => {
  const items = [
    { id: 'a', date: '2027-01-20', lat: 34.68, lng: 135.18 },
    { id: 'b', date: '2027-01-21', lat: 34.69, lng: 135.19 },
    { id: 'c', date: '2027-01-21' },
    { id: 'd', date: '2027-01-21', lat: 34.7, lng: 135.2 },
  ]
  it('같은 날 찍은 곳이 있으면 그날 것만, 지금 고치는 일정은 뺀다', () => {
    expect(tripPoints(items, '2027-01-21', 'd')).toEqual([{ lat: 34.69, lng: 135.19 }])
  })
  it('같은 날 찍은 곳이 없으면 여행 전체', () => {
    expect(tripPoints(items, '2027-01-22', null)).toHaveLength(3)
    expect(tripPoints([], '2027-01-22', null)).toEqual([])
  })
})

describe('areaView', () => {
  it('점이 없으면 null, 한 점이면 그 점 줌 15', () => {
    expect(areaView([])).toBeNull()
    expect(areaView([{ lat: 34.68, lng: 135.18 }])).toEqual({ center: [135.18, 34.68], zoom: 15 })
  })
  it('한 도시 안 점들은 도시 줌, 여러 도시는 10 에서 멈춘다', () => {
    const kobe = areaView([
      { lat: 34.68, lng: 135.18 },
      { lat: 34.7, lng: 135.2 },
    ])!
    expect(kobe.center[0]).toBeCloseTo(135.19)
    expect(kobe.zoom).toBeGreaterThan(12)
    expect(kobe.zoom).toBeLessThanOrEqual(15)
    expect(areaView([
      { lat: 34.68, lng: 135.18 },
      { lat: 35.68, lng: 139.7 },
    ])!.zoom).toBe(10)
  })
})

describe('searchArea', () => {
  it('찍은 곳 둘레를 사방 0.3도 넓힌다', () => {
    expect(searchArea([])).toBeNull()
    const box = searchArea([{ lat: 34.68, lng: 135.18 }])!
    expect(box[0][0]).toBeCloseTo(134.88)
    expect(box[1][1]).toBeCloseTo(34.98)
  })
})
