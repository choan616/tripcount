// 붙는 머리 렌더 테스트 — 제목 줄 머리는 통째로 붙고, 큰 머리는 숨은 얇은 줄과 그대로 흐르는 머리로 나뉘는지 서버 렌더로 본다 (D-110)
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { miniShown, PinnedHero, TallHero } from './stickyHero.tsx'

const bar = createElement('header', { className: 'hero-bar' }, '여행')

describe('붙는 머리', () => {
  it('제목 줄 머리는 hero-pinned 를 붙인다', () => {
    const html = renderToStaticMarkup(createElement(PinnedHero, { className: 'hero hero-entry', children: bar }))
    expect(html).toBe('<div class="hero hero-entry hero-pinned"><header class="hero-bar">여행</header></div>')
  })

  it('큰 머리는 처음엔 숨은 얇은 줄(같은 그림 상자)과 붙지 않는 머리를 그린다', () => {
    const html = renderToStaticMarkup(
      createElement(TallHero, { className: 'hero hero-schedule hero-art hero-art-kobe', artClass: 'hero-art hero-art-kobe', bar, children: bar }),
    )
    expect(html).toContain('<div class="hero-mini-wrap"><div class="hero hero-mini hero-art hero-art-kobe"')
    expect(html).toContain('inert=""')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('<div class="hero hero-mini-art hero-art hero-art-kobe" aria-hidden="true"></div>')
    expect(html).toContain('<div class="hero hero-schedule hero-art hero-art-kobe"><header class="hero-bar">여행</header></div>')
    expect(html).not.toContain('is-shown')
    expect(html).not.toContain('hero-pinned')
  })

  it('그림 없는 여행은 얇은 줄에 그림 상자를 두지 않는다', () => {
    const html = renderToStaticMarkup(createElement(TallHero, { className: 'hero hero-schedule', artClass: '', bar, children: bar }))
    expect(html).toContain('class="hero hero-mini"')
    expect(html).not.toContain('hero-mini-art')
  })

  it('머리 제목 줄이 얇은 줄 제목 자리보다 위로 가면 얇은 줄을 보인다', () => {
    expect(miniShown(120, 120)).toBe(false)
    expect(miniShown(119.5, 120)).toBe(false)
    expect(miniShown(118, 120)).toBe(true)
    expect(miniShown(-40, 120)).toBe(true)
  })
})
