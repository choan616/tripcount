// S4 '다른 날에도 넣기' 창(D-79)이 날짜·이미 있는 날·넣기 버튼 글자를 그대로 보이는지 서버 렌더로 확인한다
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { copiedToast, CopyDaysDialog } from './ScheduleFormScreen.tsx'

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}

describe('다른 날에도 넣기 창', () => {
  it('날짜와 요일, 이미 있는 날, 고른 날 수를 보인다', () => {
    const html = renderToStaticMarkup(
      createElement(CopyDaysDialog, {
        days: [
          { date: '2027-01-21', already: false },
          { date: '2027-01-22', already: true },
          { date: '2027-01-23', already: false },
        ],
        initial: ['2027-01-21', '2027-01-22'],
        busy: false,
        onCancel: () => {},
        onConfirm: () => {},
      }),
    )
    const t = text(html)
    expect(t).toContain('01.21 (목)')
    expect(t).toContain('01.22 (금) 이미 있어요')
    // 이미 있는 날은 처음에 골라도 세지 않는다
    expect(t).toContain('1일에 넣기')
  })

  it('알림 글은 두 날까지 날짜를, 더 많으면 날 수를 보인다', () => {
    expect(copiedToast(['2027-01-21'])).toBe('01.21에도 넣었어요')
    expect(copiedToast(['2027-01-21', '2027-01-22'])).toBe('01.21·01.22에도 넣었어요')
    expect(copiedToast(['2027-01-21', '2027-01-22', '2027-01-23'])).toBe('3일에 더 넣었어요')
  })
})
