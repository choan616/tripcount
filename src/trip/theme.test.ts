// 여행 머리 배경 그림 고르기 — 랜드마크 나라, 그 밖의 나라는 여행마다 고정된 기본 그림, 나라 없음은 모래색인지 확인한다
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_ART, heroArt, heroArtClass } from './theme.ts'

describe('heroArt', () => {
  it('랜드마크가 있는 나라는 그 그림', () => {
    expect(heroArt({ id: 't1', countries: ['JP'] })).toBe('kobe')
    expect(heroArt({ id: 't1', countries: ['jp', 'KR'] })).toBe('kobe')
    expect(heroArt({ id: 't1', countries: ['AU'] })).toBe('sydney')
    expect(heroArt({ id: 't1', countries: ['PT'] })).toBe('lisbon')
    expect(heroArt({ id: 't1', countries: ['tw'] })).toBe('taipei')
    expect(heroArt({ id: 't1', countries: ['ES'] })).toBe('barcelona')
    expect(heroArt({ id: 't1', countries: ['US'] })).toBe('new-york')
  })

  it('첫 나라만 본다', () => {
    expect(heroArt({ id: 't1', countries: ['FR', 'JP'] })).not.toBe('kobe')
  })

  it('랜드마크가 없는 나라는 기본 그림 넷 중 하나', () => {
    expect(DEFAULT_ART).toContain(heroArt({ id: 't1', countries: ['FR'] }))
  })

  it('같은 여행 id 면 언제나 같은 기본 그림(동행자 폰도 같다)', () => {
    const id = '7b0c6a2e-4f1d-4c55-9a3b-1e2f3a4b5c6d'
    expect(heroArt({ id, countries: ['FR'] })).toBe(heroArt({ id, countries: ['TH'] }))
    expect(heroArt({ id, countries: ['FR'] })).toBe(heroArt({ id, countries: ['FR'] }))
  })

  it('여행이 여럿이면 기본 그림 넷이 모두 나온다', () => {
    const seen = new Set(Array.from({ length: 40 }, (_, i) => heroArt({ id: `trip-${i}`, countries: ['FR'] })))
    expect(seen).toEqual(new Set(DEFAULT_ART))
  })

  it('나라가 없으면 모래색(null)', () => {
    expect(heroArt({ id: 't1', countries: [] })).toBeNull()
    expect(heroArt({ id: 't1', countries: [''] })).toBeNull()
  })
})

describe('heroArtClass', () => {
  it('그림이 있으면 공통 클래스와 그림 클래스, 없으면 빈 문자열', () => {
    expect(heroArtClass({ id: 't1', countries: ['JP'] })).toBe('hero-art hero-art-kobe')
    expect(heroArtClass({ id: 't1', countries: [] })).toBe('')
  })

  it('모든 그림에 낮·밤 screens.css 클래스와 그림 파일이 있다', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../styles/screens.css'), 'utf8')
    for (const art of ['kobe', 'sydney', 'lisbon', 'taipei', 'barcelona', 'new-york', ...DEFAULT_ART]) {
      for (const [sel, file] of [
        [`.hero.hero-art-${art} {`, art],
        [`.night .hero.hero-art-${art} {`, `${art}-night`],
      ] as const) {
        expect(css).toContain(sel)
        expect(css).toContain(`url('../assets/theme/${file}.webp')`)
        expect(() => readFileSync(resolve(import.meta.dirname, `../assets/theme/${file}.webp`))).not.toThrow()
      }
    }
  })
})
