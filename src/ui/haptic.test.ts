// 손끝 진동이 진동 API 가 있는 기기에서만 도는지 본다 (D-100)
import { afterEach, describe, expect, it, vi } from 'vitest'
import { haptic } from './haptic.ts'

afterEach(() => vi.unstubAllGlobals())

describe('haptic', () => {
  it('진동 API 가 있으면(안드로이드) 그 길이로 떤다', () => {
    const vibrate = vi.fn(() => true)
    vi.stubGlobal('navigator', { vibrate })
    haptic(8)
    expect(vibrate).toHaveBeenCalledWith(8)
  })

  it('진동 API 가 없으면(아이폰) 아무 일 없이 지나간다', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X)' })
    expect(() => haptic()).not.toThrow()
  })
})
