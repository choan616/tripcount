// 일정 탭 안내 글 고정 — + 버튼 옆 한 줄에 맞는 짧은 글, 옮길 데가 없으면 밀기만, 일정이 없으면 띄우지 않는다 (D-137·141)
import { describe, expect, it } from 'vitest'
import { GUIDE_DRAG_AND_SWIPE, GUIDE_SWIPE, scheduleGuide } from './guide.ts'

describe('scheduleGuide', () => {
  it('일정이 없으면 안내하지 않는다', () => {
    expect(scheduleGuide(0, 5)).toBeNull()
  })
  it('일정이 둘 이상이거나 날짜가 여럿이면 끌기와 밀기', () => {
    expect(scheduleGuide(3, 1)).toBe(GUIDE_DRAG_AND_SWIPE)
    expect(scheduleGuide(1, 5)).toBe(GUIDE_DRAG_AND_SWIPE)
  })
  it('하나뿐이고 날짜도 하나면 밀기만', () => {
    expect(scheduleGuide(1, 1)).toBe(GUIDE_SWIPE)
  })
  it('토스트 한 줄에 들어가게 짧다', () => {
    expect(GUIDE_DRAG_AND_SWIPE.length).toBeLessThanOrEqual(20)
  })
})
