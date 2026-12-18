// 같은 날 일정 순서 고정 — 끌어 옮기기, 시간 있는 일정의 자리, 어긋난 시간, 옛 순서 옮기기 (D-55)
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { legacyRenumber, moveItem, outOfOrderTimes, placeItem, retimeMoved, slotAt } from './order.ts'

function item(id: string, startTime?: string, order = 0, date = '2026-12-18', tripId = 't1'): ScheduleItem {
  return { id, tripId, date, title: id, order, ...(startTime !== undefined && { startTime }) }
}

const ids = (list: readonly ScheduleItem[]): string[] => list.map((i) => i.id)
const orders = (list: readonly ScheduleItem[]): number[] => list.map((i) => i.order)

describe('moveItem', () => {
  const day = [item('a', '09:00', 0), item('b', '11:00', 1), item('c', undefined, 2), item('d', undefined, 3)]
  it('남은 일정 사이 slot 자리에 넣고 order 를 0부터 다시 매긴다', () => {
    const moved = moveItem(day, 'a', 2)!
    expect(ids(moved)).toEqual(['b', 'c', 'a', 'd'])
    expect(orders(moved)).toEqual([0, 1, 2, 3])
  })
  it('맨 앞(0)과 맨 끝(남은 개수), 범위를 넘으면 끝', () => {
    expect(ids(moveItem(day, 'd', 0)!)).toEqual(['d', 'a', 'b', 'c'])
    expect(ids(moveItem(day, 'a', 3)!)).toEqual(['b', 'c', 'd', 'a'])
    expect(ids(moveItem(day, 'a', 99)!)).toEqual(['b', 'c', 'd', 'a'])
  })
  it('시간은 건드리지 않는다', () => {
    expect(moveItem(day, 'a', 1)!.find((i) => i.id === 'a')?.startTime).toBe('09:00')
  })
  it('없는 일정이면 null', () => {
    expect(moveItem(day, 'zz', 0)).toBeNull()
  })
})

describe('retimeMoved', () => {
  const timed = (id: string, startTime: string, endTime?: string): ScheduleItem => ({ ...item(id, startTime), ...(endTime !== undefined && { endTime }) })
  const show = (list: readonly ScheduleItem[]): string[] => list.map((i) => `${i.id}@${i.startTime ?? '-'}${i.endTime !== undefined ? `-${i.endTime}` : ''}`)
  const run = (day: ScheduleItem[], id: string, slot: number): ScheduleItem[] => retimeMoved(day, moveItem(day, id, slot)!, id)

  it('14시 일정을 맨 위로 옮기면 9시가 되고 나머지가 한 칸씩 밀린다', () => {
    const day = [timed('a', '09:00'), timed('b', '11:00'), timed('c', '14:00')]
    expect(show(run(day, 'c', 0))).toEqual(['c@09:00', 'a@11:00', 'b@14:00'])
  })
  it('아래로 옮겨도 같은 규칙', () => {
    const day = [timed('a', '09:00'), timed('b', '11:00'), timed('c', '14:00')]
    expect(show(run(day, 'a', 2))).toEqual(['b@09:00', 'c@11:00', 'a@14:00'])
  })
  it('끝 시간은 원래 길이를 지키고 23:59 에서 멈춘다', () => {
    const day = [timed('a', '09:00', '10:30'), timed('b', '22:00', '23:00')]
    expect(show(run(day, 'a', 1))).toEqual(['b@09:00-10:00', 'a@22:00-23:30'])
    const late = [timed('a', '09:00', '12:00'), timed('b', '23:00')]
    expect(show(run(late, 'a', 1))).toEqual(['b@09:00', 'a@23:00-23:59'])
  })
  it('시간 없는 일정은 시간 없이 그대로, 시간 있는 일정끼리 차례로 받는다', () => {
    const day = [timed('a', '09:00'), item('x'), timed('c', '14:00')]
    expect(show(run(day, 'c', 0))).toEqual(['c@09:00', 'a@14:00', 'x@-'])
  })
  it('시간 없는 일정을 옮기면 시간은 그대로', () => {
    const day = [timed('a', '09:00'), timed('b', '11:00'), item('x')]
    expect(show(run(day, 'x', 0))).toEqual(['x@-', 'a@09:00', 'b@11:00'])
  })
  it('제자리에 놓으면 어긋난 시간도 건드리지 않는다', () => {
    const day = [timed('a', '14:00'), timed('b', '09:00')]
    expect(show(run(day, 'a', 0))).toEqual(['a@14:00', 'b@09:00'])
  })
  it('바뀌지 않은 일정은 같은 객체를 돌려준다', () => {
    const day = [timed('a', '09:00'), item('x'), timed('c', '14:00')]
    const moved = moveItem(day, 'x', 0)!
    const out = retimeMoved(day, moved, 'x')
    expect(out[1]).toBe(moved[1])
  })
})

describe('slotAt', () => {
  // 남은 일정 셋의 세로 가운데가 100, 200, 300
  const mids = [100, 200, 300]
  it('일정 위쪽 반이면 그 앞, 아래쪽 반이면 그 뒤', () => {
    expect(slotAt(mids, 190)).toBe(1)
    expect(slotAt(mids, 210)).toBe(2)
  })
  it('목록 위나 아래, 일정 사이 틈에서 떼도 자리가 나온다', () => {
    expect(slotAt(mids, -50)).toBe(0)
    expect(slotAt(mids, 999)).toBe(3)
    expect(slotAt(mids, 150)).toBe(1)
  })
})

describe('placeItem', () => {
  it('시간이 있으면 그보다 늦게 시작하는 첫 일정 앞', () => {
    const day = [item('a', '09:00', 0), item('c', '12:00', 1), item('n', undefined, 2)]
    const placed = placeItem(day, item('new', '10:30', 99))
    expect(ids(placed)).toEqual(['a', 'new', 'c', 'n'])
    expect(orders(placed)).toEqual([0, 1, 2, 3])
  })
  it('늦은 일정이 없으면 마지막 시간 있는 일정 뒤, 시간 없는 일정 앞', () => {
    expect(ids(placeItem([item('a', '09:00', 0), item('n', undefined, 1)], item('new', '20:00')))).toEqual(['a', 'new', 'n'])
  })
  it('시간 있는 일정이 하나도 없으면 맨 앞', () => {
    expect(ids(placeItem([item('n1', undefined, 0), item('n2', undefined, 1)], item('new', '10:00')))).toEqual(['new', 'n1', 'n2'])
  })
  it('시간이 없으면 그날 끝', () => {
    expect(ids(placeItem([item('n1', undefined, 0), item('a', '09:00', 1)], item('new')))).toEqual(['n1', 'a', 'new'])
  })
  it('끌어 바꾼 순서는 그대로 두고 끼워 넣는다', () => {
    // 사용자가 점심(12:00)을 아침(09:00) 앞으로 끌어 둔 날
    const day = [item('lunch', '12:00', 0), item('breakfast', '09:00', 1)]
    expect(ids(placeItem(day, item('new', '10:00')))).toEqual(['new', 'lunch', 'breakfast'])
  })
  it('같은 id 가 이미 있으면 빼고 다시 넣는다', () => {
    const day = [item('a', '09:00', 0), item('b', '10:00', 1)]
    expect(ids(placeItem(day, item('a', '11:00', 0)))).toEqual(['b', 'a'])
  })
})

describe('outOfOrderTimes', () => {
  it('앞선 일정보다 이른 시간만 고른다', () => {
    const day = [item('a', '12:00', 0), item('b', '09:00', 1), item('n', undefined, 2), item('c', '10:00', 3), item('d', '13:00', 4)]
    expect([...outOfOrderTimes(day)]).toEqual(['b', 'c'])
  })
  it('날짜가 바뀌면 다시 센다(준비 칩처럼 여러 날을 한 화면에)', () => {
    const day = [item('a', '12:00', 0, '2026-12-01'), item('b', '09:00', 0, '2026-12-02')]
    expect(outOfOrderTimes(day).size).toBe(0)
  })
})

describe('legacyRenumber', () => {
  it('지금 보이던 순서(시간 → order, 시간 없는 일정은 끝)대로 날짜마다 0부터 매기고 바뀐 것만 돌려준다', () => {
    const items = [
      item('notime', undefined, 0),
      item('late', '15:00', 0),
      item('early', '09:00', 5),
      item('other-day', '08:00', 7, '2026-12-19'),
      item('other-trip', undefined, 3, '2026-12-18', 't2'),
    ]
    const changed = new Map(legacyRenumber(items).map((i) => [i.id, i.order]))
    expect(Object.fromEntries(changed)).toEqual({ early: 0, late: 1, notime: 2, 'other-day': 0, 'other-trip': 0 })
  })
  it('이미 맞으면 아무것도 돌려주지 않는다', () => {
    expect(legacyRenumber([item('a', '09:00', 0), item('b', undefined, 1)])).toEqual([])
  })
})
