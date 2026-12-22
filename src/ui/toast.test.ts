// 저장 알림 상태 테스트 — 띄우면 보이고, 정한 시간 뒤 사라지는 움직임을 거쳐 지워지며, 새 알림은 앞의 것을 바꾼다
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentToast, dismissToast, runToastAction, showToast, subscribeToast, TOAST_ACTION_MS, TOAST_LEAVE_MS, TOAST_SHOW_MS } from './toast.ts'

describe('저장 알림', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    dismissToast()
    vi.useRealTimers()
  })

  it('띄우면 보이고 시간이 지나면 사라진다', () => {
    const seen: (string | null)[] = []
    const off = subscribeToast(() => seen.push(currentToast()?.text ?? null))
    showToast('라멘 ¥1,200 저장했어요')
    expect(currentToast()).toMatchObject({ text: '라멘 ¥1,200 저장했어요', leaving: false })
    vi.advanceTimersByTime(TOAST_SHOW_MS)
    expect(currentToast()?.leaving).toBe(true)
    vi.advanceTimersByTime(TOAST_LEAVE_MS)
    expect(currentToast()).toBeNull()
    expect(seen).toEqual(['라멘 ¥1,200 저장했어요', '라멘 ¥1,200 저장했어요', null])
    off()
  })

  it('새 알림은 앞의 것을 바꾸고 시간을 처음부터 잰다', () => {
    showToast('첫째')
    vi.advanceTimersByTime(TOAST_SHOW_MS - 100)
    showToast('둘째')
    vi.advanceTimersByTime(TOAST_SHOW_MS - 100)
    expect(currentToast()).toMatchObject({ text: '둘째', leaving: false })
    vi.advanceTimersByTime(100 + TOAST_LEAVE_MS)
    expect(currentToast()).toBeNull()
  })

  it('버튼이 달린 알림은 더 오래 보이고, 누르면 닫힌 뒤 한 번만 돈다 (D-119)', () => {
    const run = vi.fn()
    showToast('지웠어요', { label: '되돌리기', run })
    vi.advanceTimersByTime(TOAST_SHOW_MS)
    expect(currentToast()?.leaving).toBe(false)
    runToastAction()
    runToastAction()
    expect(currentToast()).toBeNull()
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('버튼이 달린 알림도 시간이 지나면 사라진다', () => {
    showToast('지웠어요', { label: '되돌리기', run: () => {} })
    vi.advanceTimersByTime(TOAST_ACTION_MS + TOAST_LEAVE_MS)
    expect(currentToast()).toBeNull()
  })

  it('누르면 바로 지워진다', () => {
    showToast('닫기')
    dismissToast()
    expect(currentToast()).toBeNull()
  })

  it('보일 시간을 주면 그만큼 보인다(긴 안내 글)', () => {
    showToast('긴 안내', undefined, { ms: TOAST_SHOW_MS * 2, tone: 'guide' })
    expect(currentToast()?.tone).toBe('guide')
    vi.advanceTimersByTime(TOAST_SHOW_MS)
    expect(currentToast()?.leaving).toBe(false)
    vi.advanceTimersByTime(TOAST_SHOW_MS)
    expect(currentToast()?.leaving).toBe(true)
  })
})
