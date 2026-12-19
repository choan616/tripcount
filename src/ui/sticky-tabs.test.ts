// 여행 안 네 탭 머리를 통째로 붙이고 지도 층이 붙은 머리 위로 올라오지 않는지 소스로 확인한다 (D-117)
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string): string => readFileSync(resolve(import.meta.dirname, path), 'utf8')

describe('여행 안 탭 붙는 머리 (D-117)', () => {
  it('일정·지출·결산·준비물 머리는 모두 통째로 붙는 PinnedHero 다', () => {
    for (const file of ['ScheduleScreen', 'ExpenseListScreen', 'SummaryScreen', 'ChecklistScreen']) {
      const src = read(`../screens/${file}.tsx`)
      expect(src, file).toMatch(/<PinnedHero className=\{`hero [a-z-]+ hero-tab /)
      expect(src, file).not.toContain('<TallHero')
    }
  })

  it('하루 지도 상자는 MapLibre 층(z-index 99999)을 안에 가둔다', () => {
    const css = read('../styles/screens.css')
    const start = css.indexOf('\n.day-map-box {')
    const rule = css.slice(start, css.indexOf('}', start))
    expect(rule).toContain('isolation: isolate')
  })
})
