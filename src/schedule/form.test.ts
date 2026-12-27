// S4 폼 검사·조립 고정 — 시간 짝, 빈 칸 빼기, 좌표는 폼 값대로·장소 ID 는 장소가 바뀌면 버리기
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { clearTime, formToItem, itemToForm, validateScheduleForm, type ScheduleForm } from './form.ts'

const form = (patch: Partial<ScheduleForm> = {}): ScheduleForm => ({
  date: '2026-12-18',
  startTime: '',
  endTime: '',
  title: '오사카성',
  place: '',
  transit: '',
  tips: '',
  memo: '',
  coords: null,
  ...patch,
})

describe('validateScheduleForm', () => {
  it('이름과 날짜만 있으면 통과', () => {
    expect(validateScheduleForm(form())).toEqual({})
  })
  it('이름·날짜가 없으면 막는다', () => {
    expect(validateScheduleForm(form({ title: ' ', date: '' }))).toMatchObject({ title: expect.any(String), date: expect.any(String) })
  })
  it('종료만 있거나 종료가 앞서면 막는다', () => {
    expect(validateScheduleForm(form({ endTime: '12:00' })).startTime).toBeDefined()
    expect(validateScheduleForm(form({ startTime: '15:00', endTime: '12:00' })).endTime).toBeDefined()
    expect(validateScheduleForm(form({ startTime: '15:00', endTime: '15:00' }))).toEqual({})
    expect(validateScheduleForm(form({ startTime: '25:00' })).startTime).toBeDefined()
  })
})

describe('formToItem', () => {
  const base = { id: 's1', tripId: 't1', order: 2 }
  it('빈 칸은 키째 빼고 앞뒤 공백을 자른다', () => {
    const item = formToItem(form({ title: ' 점심 ', place: ' 도톤보리 ', startTime: '12:30' }), base)
    expect(item).toEqual({ id: 's1', tripId: 't1', order: 2, date: '2026-12-18', title: '점심', place: '도톤보리', startTime: '12:30' })
  })
  it('장소 이름이 같으면 장소 ID 를 두고, 바뀌면 버린다. 좌표는 폼 값을 따른다 (D-56)', () => {
    const existing: ScheduleItem = { ...base, date: '2026-12-18', title: '성', place: '오사카성', placeId: 'p', lat: 1, lng: 2 }
    expect(formToItem(itemToForm(existing), base, existing)).toEqual(existing)
    const moved = formToItem({ ...itemToForm(existing), place: '난바' }, base, existing)
    expect(moved.placeId).toBeUndefined()
    expect([moved.lat, moved.lng]).toEqual([1, 2])
    const cleared = formToItem({ ...itemToForm(existing), coords: null }, base, existing)
    expect(cleared.lat).toBeUndefined()
    expect(cleared.lng).toBeUndefined()
  })
  it('교통편·알아 둘 것도 싣고, 비우면 뺀다 (D-153)', () => {
    const item = formToItem(form({ transit: ' 시티 루프 버스 ', tips: '화요일 휴무' }), base)
    expect(item).toMatchObject({ transit: '시티 루프 버스', tips: '화요일 휴무' })
    expect(itemToForm(item)).toMatchObject({ transit: '시티 루프 버스', tips: '화요일 휴무' })
    const cleared = formToItem({ ...itemToForm(item), transit: ' ', tips: '' }, base, item)
    expect('transit' in cleared || 'tips' in cleared).toBe(false)
  })
  it('새로 고른 좌표를 싣는다', () => {
    const item = formToItem(form({ coords: { lat: 34.68, lng: 135.18 } }), base)
    expect([item.lat, item.lng]).toEqual([34.68, 135.18])
  })
})

describe('clearTime (D-89)', () => {
  it('끝만 지우면 시작은 남는다', () => {
    expect(clearTime(form({ startTime: '09:00', endTime: '10:00' }), 'endTime')).toEqual(form({ startTime: '09:00' }))
  })
  it('시작을 지우면 끝도 지워 시간 없는 일정이 되고, 저장하면 시간 키가 빠진다', () => {
    const cleared = clearTime(form({ startTime: '09:00', endTime: '10:00' }), 'startTime')
    expect(cleared).toEqual(form())
    expect(validateScheduleForm(cleared)).toEqual({})
    const existing: ScheduleItem = { id: 's1', tripId: 't1', order: 1, date: '2026-12-18', title: '오사카성', startTime: '09:00', endTime: '10:00' }
    expect(formToItem(cleared, { id: 's1', tripId: 't1', order: 1 }, existing)).toEqual({ id: 's1', tripId: 't1', order: 1, date: '2026-12-18', title: '오사카성' })
  })
})
