// 하루 지도 펼침 기억 고정 — 처음엔 펼침, 접으면 접힘을 기억, 저장소를 못 쓰면 펼침 (D-72)
import { describe, expect, it } from 'vitest'
import { OPEN_KEY, readDayMapOpen } from './DayMap.tsx'

function storage(values: Record<string, string>): Pick<Storage, 'getItem'> {
  return { getItem: (key) => values[key] ?? null }
}

describe('readDayMapOpen', () => {
  it('접은 적이 없으면 펼친 채 시작한다', () => {
    expect(readDayMapOpen(storage({}))).toBe(true)
  })
  it('닫힘이 기본이던 옛 키의 값은 보지 않는다', () => {
    expect(readDayMapOpen(storage({ 'tripcount.dayMapOpen': '0' }))).toBe(true)
  })
  it('접으면 접힘, 다시 펴면 펼침을 기억한다', () => {
    expect(readDayMapOpen(storage({ [OPEN_KEY]: '0' }))).toBe(false)
    expect(readDayMapOpen(storage({ [OPEN_KEY]: '1' }))).toBe(true)
  })
  it('저장소를 못 읽으면 펼침', () => {
    expect(readDayMapOpen({ getItem: () => { throw new Error('denied') } })).toBe(true)
  })
})
