// 일정 가져오기(D-90)의 읽기 검사·같은 일정 찾기·순서 매기기를 고정한다
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { parseImport, planImport, type ImportEntry } from './import.ts'

const range = { min: '2026-12-08', max: '2027-01-24' }

function item(id: string, date: string, title: string, order: number, extra: Partial<ScheduleItem> = {}): ScheduleItem {
  return { id, tripId: 't', date, title, order, ...extra }
}

function ids(): () => string {
  let n = 0
  return () => `new${++n}`
}

describe('일정 가져오기 글 읽기', () => {
  it('``` 줄과 앞뒤 말이 붙어 있어도 JSON 만 읽는다', () => {
    const text = '받은 글\n```json\n{"format":"tripcount-schedule","items":[{"date":"2027-01-21","title":" 점심 ","startTime":"11:30","endTime":"13:00","lat":34.6,"lng":135.1}]}\n```\n끝'
    const r = parseImport(text, range)
    expect(r).toEqual({ ok: true, entries: [{ date: '2027-01-21', title: '점심', startTime: '11:30', endTime: '13:00', lat: 34.6, lng: 135.1 }] })
  })

  it('틀린 칸을 번호와 함께 모두 알려 준다', () => {
    const text = JSON.stringify({
      items: [
        { date: '2027-1-21', title: '' },
        { date: '2027-02-01', title: '밖', startTime: '25:00' },
        { date: '2027-01-21', title: '위치', lat: 34 },
        { date: '2027-01-21', title: '시간', startTime: '15:00', endTime: '14:00' },
      ],
    })
    const r = parseImport(text, range)
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.errors).toEqual([
      '1번째 일정: 이름이 없어요',
      '1번째 일정: 날짜가 YYYY-MM-DD 모양이 아니에요',
      '2번째 일정: 2027-02-01 는 이 여행 기간 밖이에요',
      '2번째 일정: 시작 시간은 14:30 모양이어야 해요',
      '3번째 일정: 위치는 lat·lng 둘 다 있어야 해요',
      '4번째 일정: 끝 시간이 시작보다 빨라요',
    ])
  })

  it('잘린 글과 빈 목록은 읽지 않는다', () => {
    expect(parseImport('{"items":[{"date":', range).ok).toBe(false)
    expect(parseImport('{"items":[]}', range).ok).toBe(false)
    expect(parseImport('안녕', range).ok).toBe(false)
  })
})

describe('일정 가져오기 계획', () => {
  const existing = [
    item('a', '2027-01-20', '고베도착', 0, { startTime: '14:00', place: '공항', lat: 34.63, lng: 135.22 }),
    item('b', '2027-01-20', '고베 하버랜드', 1, { startTime: '16:00' }),
    item('c', '2027-01-20', '포트타워 방문', 2, { startTime: '18:30', placeId: 'g1', lat: 34.68, lng: 135.18 }),
    item('d', '2027-01-20', '호텔 복귀', 3, { startTime: '21:30' }),
    item('x', '2027-01-21', '남는 일정', 0),
    item('o', '2027-01-20', '다른 여행', 0, { tripId: 'other' }),
  ]

  it('id 로 고치고, 이름으로 찾고, 없으면 더하며 가져온 날은 붙여 넣은 순서로 다시 매긴다', () => {
    const entries: ImportEntry[] = [
      { id: 'a', date: '2027-01-20', title: '고베도착', startTime: '14:00', place: '공항', lat: 34.63, lng: 135.22 },
      { date: '2027-01-20', title: '메리켄 파크', startTime: '16:00' },
      { id: 'c', date: '2027-01-20', title: '포트타워 방문', startTime: '16:00', endTime: '18:00', lat: 34.6826, lng: 135.1867 },
      { date: '2027-01-20', title: '고베 하버랜드', startTime: '18:30', transit: '걸어서 10분', tips: '현금만', memo: '저녁' },
      { date: '2027-01-21', title: '점심' },
    ]
    const plan = planImport(existing, entries, 't', ids())
    expect(plan.rows.map((r) => [r.kind, r.item.id, r.item.order])).toEqual([
      ['same', 'a', 0],
      ['add', 'new1', 1],
      ['update', 'c', 2],
      ['update', 'b', 3],
      ['add', 'new2', 0],
    ])
    // 좌표가 바뀐 일정은 예전 구글 장소 ID 를 버린다
    expect(plan.rows[2]!.item).toEqual(item('c', '2027-01-20', '포트타워 방문', 2, { startTime: '16:00', endTime: '18:00', lat: 34.6826, lng: 135.1867 }))
    expect(plan.rows[3]!.before?.startTime).toBe('16:00')
    expect(plan.rows[3]!.item).toMatchObject({ transit: '걸어서 10분', tips: '현금만', memo: '저녁' })
    expect(plan.adds).toBe(2)
    expect(plan.updates).toBe(2)
    // 가져오기에 없던 일정은 그날 뒤로, 원래 순서대로
    const written = new Map(plan.writes.map((w) => [w.id, w] as const))
    expect(written.get('d')?.order).toBe(4)
    expect(written.get('x')?.order).toBe(1)
    expect(written.has('a')).toBe(false)
    expect(written.has('o')).toBe(false)
  })

  it('같은 글을 두 번 가져와도 겹치지 않는다', () => {
    const entries: ImportEntry[] = [
      { date: '2027-01-21', title: '점심', startTime: '11:30' },
      { date: '2027-01-21', title: '기타노이진칸' },
    ]
    const first = planImport(existing, entries, 't', ids())
    const after = [...existing.filter((e) => !first.writes.some((w) => w.id === e.id)), ...first.writes]
    const second = planImport(after, entries, 't', ids())
    expect(second.adds).toBe(0)
    expect(second.updates).toBe(0)
    expect(second.writes).toEqual([])
  })

  it('다른 날로 옮긴 일정이 떠난 날도 순서를 다시 매긴다', () => {
    const plan = planImport(existing, [{ id: 'b', date: '2027-01-21', title: '고베 하버랜드' }], 't', ids())
    const written = new Map(plan.writes.map((w) => [w.id, w] as const))
    expect(written.get('b')).toMatchObject({ date: '2027-01-21', order: 0 })
    expect(written.get('x')?.order).toBe(1)
    expect(written.get('c')?.order).toBe(1)
    expect(written.get('d')?.order).toBe(2)
  })
})
