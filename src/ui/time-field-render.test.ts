// 시간 입력란 렌더 테스트 — 브라우저 시간 칸이 아니라 읽기 전용 칸으로 그려지고 휠은 닫혀 시작하는지 서버 렌더로 본다 (D-96)
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import TimeField from './TimeField.tsx'

const render = (value: string): string =>
  renderToStaticMarkup(createElement(TimeField, { id: 'schedule-startTime', label: '시작 시간', value, fallback: '09:00', onChange: () => {} }))

describe('시간 입력란', () => {
  it('브라우저 time 칸이 아니고 휴대폰 키보드도 띄우지 않는다', () => {
    const html = render('14:30')
    expect(html).not.toContain('type="time"')
    expect(html).toContain('readOnly=""')
    expect(html).toContain('inputMode="none"')
    expect(html).toContain('value="14:30"')
  })
  it('빈 칸은 --:-- 로 보이고 휠은 닫혀 있다', () => {
    const html = render('')
    expect(html).toContain('placeholder="--:--"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('time-sheet')
  })
  it('영수증 칸 모양 클래스와 이름을 받는다 (D-104)', () => {
    const html = renderToStaticMarkup(
      createElement(TimeField, { className: 'receipt-input is-low', 'aria-label': '시간', label: '시간', value: '14:37', fallback: '12:00', onChange: () => {} }),
    )
    expect(html).toContain('class="time-field num receipt-input is-low"')
    expect(html).toContain('aria-label="시간"')
    expect(html).toContain('value="14:37"')
  })
})
