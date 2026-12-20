// 같은 날 일정의 순서 — 끌어 옮기기(시간 따라 바꾸기), 두 일정 맞바꾸기, 시간 있는 일정의 자리 찾기, 순서와 어긋난 시간 찾기, 옛 순서 옮기기 (D-55, D-97, D-120)
import type { ClockTime, ScheduleItem } from '../db/schema.ts'
import { fromMinutes, toMinutes } from './clock.ts'

/**
 * 옛 정렬(시작 시간 → order, 시간 없는 일정은 끝)로 보이던 순서를 order 0, 1, 2 … 로 굳힌다.
 * 여행·날짜마다 따로 매기고, order 가 바뀐 일정만 새 객체로 돌려준다.
 * DB v3 마이그레이션과, v3 전에 만든 백업·공유 파일을 읽을 때 같은 답을 내야 하므로 **고치지 않는다**
 */
export function legacyRenumber(items: readonly ScheduleItem[]): ScheduleItem[] {
  const groups = new Map<string, ScheduleItem[]>()
  for (const item of items) {
    const key = `${item.tripId}\u0000${item.date}`
    const list = groups.get(key)
    if (list === undefined) groups.set(key, [item])
    else list.push(item)
  }
  const changed: ScheduleItem[] = []
  for (const list of groups.values()) {
    list.sort((a, b) => codeUnits(a.startTime ?? '~', b.startTime ?? '~') || a.order - b.order || codeUnits(a.id, b.id))
    list.forEach((item, order) => {
      if (item.order !== order) changed.push({ ...item, order })
    })
  }
  return changed
}

function codeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** 순서대로 받은 하루 일정에 order 0, 1, 2 … 를 다시 매긴다 */
function renumber(list: readonly ScheduleItem[]): ScheduleItem[] {
  return list.map((item, order) => (item.order === order ? item : { ...item, order }))
}

/**
 * 끌어 놓기. 하루 일정(지금 순서대로)에서 fromId 를 빼고, 남은 일정 사이 slot 번째 자리(0 이면 맨 앞, 남은 개수면 맨 끝)에 넣는다.
 * fromId 가 없으면 null
 */
export function moveItem(day: readonly ScheduleItem[], fromId: string, slot: number): ScheduleItem[] | null {
  const from = day.findIndex((i) => i.id === fromId)
  if (from < 0) return null
  const list = [...day]
  const [moved] = list.splice(from, 1)
  list.splice(Math.max(0, Math.min(slot, list.length)), 0, moved!)
  return renumber(list)
}

/**
 * 끌어 놓은 뒤 시간을 순서에 맞춘다 (D-97). 그날 시작 시간들은 자리에 그대로 두고 일정만 그 자리로 들어간다 —
 * 9·11·14시 중 14시 일정을 맨 위로 옮기면 그 일정이 9시, 나머지가 11·14시로 한 칸씩 밀린다.
 * 시간 있는 일정들의 시작 시간을 이른 순으로 늘어놓고, 옮긴 뒤 순서대로 시간 있는 일정에 하나씩 준다. 끝 시간은 원래 길이를 지킨다(23:59 에서 멈춤).
 * 시간 없는 일정은 그대로 시간 없이 두고, 시간 없는 일정을 옮겼거나 자리가 안 바뀌었으면 시간을 건드리지 않는다
 */
export function retimeMoved(before: readonly ScheduleItem[], after: readonly ScheduleItem[], movedId: string): ScheduleItem[] {
  const moved = before.find((i) => i.id === movedId)
  const samePlace = before.findIndex((i) => i.id === movedId) === after.findIndex((i) => i.id === movedId)
  if (moved?.startTime === undefined || samePlace) return [...after]
  const starts = before.flatMap((i) => (i.startTime === undefined ? [] : [i.startTime])).sort()
  let next = 0
  return after.map((item) => {
    if (item.startTime === undefined) return item
    const start = starts[next++]!
    if (start === item.startTime) return item
    const changed: ScheduleItem = { ...item, startTime: start }
    const from = toMinutes(item.startTime)
    const to = item.endTime === undefined ? null : toMinutes(item.endTime)
    const begin = toMinutes(start)
    if (from !== null && to !== null && begin !== null) changed.endTime = fromMinutes(begin + (to - from))
    return changed
  })
}

/**
 * 두 일정의 자리를 맞바꾼다 (D-120). 날짜와 order 를 서로 주고받는다 — 다른 날 일정끼리도 된다.
 * 시간은 끌기(D-97)처럼 자리에 붙어 있다: 둘 다 시작 시간이 있으면 시작 시간도 주고받고 끝 시간은 각자 원래 길이를 지킨다(23:59 에서 멈춤).
 * 한쪽이라도 시간이 없으면 시간은 그대로 둔다(끌기에서 시간 없는 일정을 옮길 때와 같다). 같은 일정이면 null.
 * 같은 둘을 한 번 더 맞바꾸면 처음대로 돌아온다(되돌리기)
 */
export function swapItems(a: ScheduleItem, b: ScheduleItem): [ScheduleItem, ScheduleItem] | null {
  if (a.id === b.id) return null
  const nextA: ScheduleItem = { ...a, date: b.date, order: b.order }
  const nextB: ScheduleItem = { ...b, date: a.date, order: a.order }
  if (a.startTime !== undefined && b.startTime !== undefined) {
    retimeTo(nextA, a, b.startTime)
    retimeTo(nextB, b, a.startTime)
  }
  return [nextA, nextB]
}

/** next 의 시작을 start 로 바꾸고 끝 시간은 원래(was) 길이를 지킨다 */
function retimeTo(next: ScheduleItem, was: ScheduleItem, start: ClockTime): void {
  next.startTime = start
  const from = was.startTime === undefined ? null : toMinutes(was.startTime)
  const to = was.endTime === undefined ? null : toMinutes(was.endTime)
  const begin = toMinutes(start)
  if (from !== null && to !== null && begin !== null) next.endTime = fromMinutes(begin + (to - from))
}

/**
 * 손가락 높이 y 로 놓을 자리를 고른다. mids 는 끄는 일정을 뺀 같은 날 일정들의 화면 세로 가운데(위에서부터 순서대로).
 * 가운데보다 아래로 내려간 일정 수가 자리 번호다 — 일정 위쪽 반이면 그 앞, 아래쪽 반이면 그 뒤
 */
export function slotAt(mids: readonly number[], y: number): number {
  let slot = 0
  for (const mid of mids) if (y > mid) slot++
  return slot
}

/**
 * 새로 만들었거나 시간·날짜를 바꾼 일정을 하루 일정(지금 순서대로, 그 일정은 빼고)에 넣는다.
 * 시간이 있으면 그보다 늦게 시작하는 첫 일정 앞에, 그런 일정이 없으면 마지막 시간 있는 일정 뒤에 둔다.
 * 시간이 없으면 그날 끝에 둔다
 */
export function placeItem(day: readonly ScheduleItem[], item: ScheduleItem): ScheduleItem[] {
  const list = day.filter((i) => i.id !== item.id)
  let at = list.length
  if (item.startTime !== undefined) {
    const start = item.startTime
    const later = list.findIndex((i) => i.startTime !== undefined && i.startTime > start)
    if (later >= 0) at = later
    else {
      let lastTimed = -1
      list.forEach((i, idx) => {
        if (i.startTime !== undefined) lastTimed = idx
      })
      at = lastTimed + 1
    }
  }
  list.splice(at, 0, item)
  return renumber(list)
}

/** 앞선 일정보다 이른 시작 시간을 가진 일정 id. 화면이 그 시간 글자를 흐리게 보인다 */
export function outOfOrderTimes(day: readonly ScheduleItem[]): Set<string> {
  const out = new Set<string>()
  const latest = new Map<string, ClockTime>()
  for (const item of day) {
    if (item.startTime === undefined) continue
    const seen = latest.get(item.date)
    if (seen !== undefined && item.startTime < seen) out.add(item.id)
    else latest.set(item.date, item.startTime)
  }
  return out
}
