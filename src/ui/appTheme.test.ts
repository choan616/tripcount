// 앱 테마 고정 — 모르는 값은 기본 테마, tokens.css 에 테마 블록이 있고 상태 표시줄 색이 머리 바탕과 같다 (D-111)
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_THEMES, DEFAULT_THEME, parseTheme } from './appTheme.ts'

const css = readFileSync(resolve(import.meta.dirname, '../styles/tokens.css'), 'utf8')

describe('parseTheme', () => {
  it('아는 테마는 그대로, 비었거나 모르는 값은 기본 테마', () => {
    expect(parseTheme('forest')).toBe('forest')
    expect(parseTheme('berry')).toBe('berry')
    expect(parseTheme(null)).toBe(DEFAULT_THEME)
    expect(parseTheme('sand')).toBe(DEFAULT_THEME)
  })
})

describe('tokens.css', () => {
  it('기본이 아닌 테마마다 [data-theme] 블록이 있다', () => {
    for (const t of APP_THEMES.filter((t) => t.id !== DEFAULT_THEME)) {
      expect(css).toContain(`[data-theme='${t.id}'] {`)
    }
  })
})

describe('theme-color', () => {
  it('테마마다 상태 표시줄 색이 tokens.css 의 머리 바탕과 같다', () => {
    for (const t of APP_THEMES) {
      const sel = t.id === DEFAULT_THEME ? ':root {' : `[data-theme='${t.id}'] {`
      const start = css.indexOf(sel)
      const block = css.slice(start, css.indexOf('}', start))
      expect(block.toLowerCase()).toContain(`--theme-schedule: ${t.themeColor.toLowerCase()};`)
    }
  })
})
