// 트립샐러드 꾸밈 렌더 테스트 — 친구 셋이 다 그려지고 읽기 프로그램에 숨는지, 말풍선이 안내 글을 그대로 담는지 서버 렌더로 본다 (D-113)
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FriendSay, Garnish, Mascot } from './Salad.tsx'

describe('트립샐러드 꾸밈', () => {
  it('마스코트는 테마별 친구 셋을 다 그리고 CSS 가 하나만 보인다', () => {
    const html = renderToStaticMarkup(createElement(Mascot))
    expect(html).toContain('class="friend friend-lime"')
    expect(html).toContain('class="friend friend-avocado"')
    expect(html).toContain('class="friend friend-radish"')
    expect(html).toContain('aria-hidden="true"')
  })
  it('빈 화면 말풍선은 안내 글을 그대로 담는다', () => {
    const html = renderToStaticMarkup(createElement(FriendSay, null, createElement('p', { className: 'empty-text' }, '이날 일정이 없어요.')))
    expect(html).toContain('class="friend-say"')
    expect(html).toContain('<div class="friend-bubble"><p class="empty-text">이날 일정이 없어요.</p></div>')
  })
  it('토핑 조각은 장식이라 읽기 프로그램이 건너뛴다', () => {
    const html = renderToStaticMarkup(createElement(Garnish))
    expect(html).toContain('class="garnish"')
    expect(html).toContain('aria-hidden="true"')
  })
})
