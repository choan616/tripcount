// D-day 플립 숫자판 테스트 — 출발 전 카드에만 판이 나오고, 처음 뜰 때 남은 날 + 5 에서 하루씩 내려오며 세는지(한 실행에 한 번) 확인한다 (D-98, D-99, D-145)
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Trip } from '../db/schema.ts'
import { FeaturedTrip } from '../screens/TripListScreen.tsx'
import { firstValue, FlipCountdown, nextValue, resetFlipMemory, startValue } from './FlipCountdown.tsx'

const trip: Trip = {
  id: 't', name: '고베', startDate: '2027-01-20', endDate: '2027-01-24', countries: ['JP'], baseCurrency: 'JPY', homeCurrency: 'KRW',
  travelers: [{ id: 'a', name: '초안' }], createdAt: '2026-12-01T00:00',
}

const card = (today: string): string =>
  renderToStaticMarkup(createElement(MemoryRouter, null, createElement(FeaturedTrip, { trip, today, expenses: [] })))

describe('D-day 플립 숫자판', () => {
  beforeEach(() => resetFlipMemory())

  it('출발 전 카드는 D 판과 숫자 판을 보이고, 읽기 프로그램에는 출발까지 N일로 읽힌다', () => {
    const html = card('2026-12-18')
    expect(html).toContain('flip-countdown')
    expect(html).toContain('<span class="visually-hidden">출발까지 33일</span>')
    expect(html).toContain('flip-row" aria-hidden="true"')
    // D 판 하나 + 숫자 판 둘
    expect(html.match(/class="flip-tile[ "]/g)).toHaveLength(3)
    expect(html).toContain('flip-tile is-accent')
    // 서버 렌더(움직임 없음)에서는 넘기는 반쪽을 그리지 않는다
    expect(html).not.toContain('flip-flap')
    expect(html).not.toContain('featured-label')
  })

  it('진행 중 카드는 판 없이 전처럼 N일째 글자다', () => {
    const html = card('2027-01-21')
    expect(html).toContain('<div class="featured-label">진행 중 · 2일째</div>')
    expect(html).not.toContain('flip-')
  })

  it('넘길 수 있으면 처음 보는 카드는 남은 날 + 5 에서 시작하고, 판 수가 바뀌지 않게 멈춘다', () => {
    expect(startValue(33, 't:33', true)).toBe(38)
    expect(startValue(3, 't:3', true)).toBe(8)
    expect(startValue(5, 't:5', true)).toBe(9)
    expect(startValue(97, 't:97', true)).toBe(99)
    expect(startValue(120, 't:120', true)).toBe(125)
  })

  it('셀 수 없을 때(서버 렌더)나 이 실행에서 이미 본 카드는 바로 남은 날을 보인다', () => {
    expect(startValue(33, 't:33', false)).toBe(33)
    // 한 번 그려 effect 가 돌아야 기록되므로 서버 렌더로는 기록되지 않는다 → 여전히 처음
    expect(startValue(33, 't:33', true)).toBe(38)
  })

  describe('카드가 처음 그려질 때', () => {
    afterEach(() => vi.unstubAllGlobals())

    // 760d7d5 는 '움직임 줄이기 켜짐'을 '셀 수 있음' 자리에 넘겨, 보통 기기에서 세기가 아예 돌지 않았다
    it('브라우저(움직임 줄이기 꺼짐)에서는 남은 날 + 5 에서 시작한다', () => {
      vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
      expect(firstValue(33, 't:33')).toBe(38)
    })

    it('움직임 줄이기가 켜져 있어도 센다', () => {
      vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
      expect(firstValue(33, 't:33')).toBe(38)
    })

    it('서버 렌더(window 없음)에서는 바로 남은 날', () => {
      expect(firstValue(33, 't:33')).toBe(33)
    })
  })

  it('하루씩 남은 날까지 내려오고 닿으면 멈춘다', () => {
    const steps: number[] = []
    let cur = 38
    while (cur !== 33) {
      cur = nextValue(cur, 33)
      steps.push(cur)
    }
    expect(steps).toEqual([37, 36, 35, 34, 33])
    expect(nextValue(33, 33)).toBe(33)
    // 자정을 넘겨 남은 날이 줄면 그쪽으로
    expect(nextValue(33, 32)).toBe(32)
  })

  it('앞자리 0 없이 숫자 판 수는 남은 날 자리 수와 같다', () => {
    expect(renderToStaticMarkup(createElement(FlipCountdown, { days: 5, flipKey: 'x' })).match(/class="flip-tile"/g)).toHaveLength(1)
    const html = renderToStaticMarkup(createElement(FlipCountdown, { days: 40, flipKey: 'x' }))
    expect(html.match(/class="flip-tile"/g)).toHaveLength(2)
  })
})
