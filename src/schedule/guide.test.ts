// 일정 탭 안내 글 고정 — 일정 수·날짜 칩 수에 따라 끌기 안내를 고르고, 일정이 없으면 띄우지 않는다
import { describe, expect, it } from 'vitest'
import { GUIDE_DRAG_DAY, GUIDE_DRAG_ORDER, GUIDE_SWIPE, scheduleGuide } from './guide.ts'

describe('scheduleGuide', () => {
  it('일정이 없으면 안내하지 않는다', () => {
    expect(scheduleGuide(0, 5)).toBeNull()
  })
  it('일정이 둘 이상이면 순서 바꾸기와 밀기를 안내한다', () => {
    expect(scheduleGuide(3, 5)).toBe(`${GUIDE_DRAG_ORDER} ${GUIDE_SWIPE}`)
  })
  it('하나뿐이면 다른 날로 옮기기와 밀기를 안내한다', () => {
    expect(scheduleGuide(1, 5)).toBe(`${GUIDE_DRAG_DAY} ${GUIDE_SWIPE}`)
  })
  it('하나뿐이고 날짜도 하나면 밀기만 안내한다', () => {
    expect(scheduleGuide(1, 1)).toBe(GUIDE_SWIPE)
  })
})
