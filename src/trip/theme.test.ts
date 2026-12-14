// 여행 머리 배경 그림 고르기 — 첫 나라만 보고, 그림 없는 나라는 모래색 그대로인지 확인한다
import { describe, expect, it } from 'vitest'
import { heroArtClass } from './theme.ts'

describe('heroArtClass', () => {
  it('일본 여행은 고베 그림', () => {
    expect(heroArtClass({ countries: ['JP'] })).toBe('hero-art-kobe')
    expect(heroArtClass({ countries: ['jp', 'KR'] })).toBe('hero-art-kobe')
  })

  it('첫 나라만 본다', () => {
    expect(heroArtClass({ countries: ['TW', 'JP'] })).toBe('')
  })

  it('그림 없는 나라·나라 없음은 빈 문자열', () => {
    expect(heroArtClass({ countries: ['PT'] })).toBe('')
    expect(heroArtClass({ countries: [] })).toBe('')
  })
})
