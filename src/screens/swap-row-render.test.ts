// 맞바꾸기 고르는 중(D-120) 일정 줄이 고르기 버튼으로 바뀌고 편집·지우기가 숨는지 서버 렌더로 확인한다
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { ItemRow } from './ScheduleScreen.tsx'

const item: ScheduleItem = { id: 'a', tripId: 't1', date: '2027-01-21', title: '하버랜드', startTime: '13:00', order: 0 }

function render(swap: { picked: boolean; onPick: () => void } | undefined): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(ItemRow, {
        item,
        showDate: false,
        tripId: 't1',
        expenses: [],
        categories: new Map(),
        homeCurrency: 'KRW',
        dropActive: false,
        dropSide: undefined,
        timeOff: false,
        pinNumber: undefined,
        onShowOnMap: undefined,
        onDelete: () => {},
        swap,
        dragProps: {},
      }),
    ),
  )
}

describe('맞바꾸기 고르는 줄', () => {
  it('평소엔 편집·지우기 버튼이 있다', () => {
    const html = render(undefined)
    expect(html).toContain('하버랜드 편집')
    expect(html).toContain('하버랜드 지우기')
    expect(html).not.toContain('맞바꾸기로 고르기')
  })
  it('고르는 중엔 줄이 고르기 버튼이 되고 편집·지우기는 숨는다', () => {
    const html = render({ picked: false, onPick: () => {} })
    expect(html).toContain('하버랜드 맞바꾸기로 고르기')
    expect(html).toContain('aria-pressed="false"')
    expect(html).not.toContain('하버랜드 편집')
    expect(html).not.toContain('하버랜드 지우기')
    expect(html).not.toContain('data-swap-picked')
  })
  it('먼저 고른 줄은 눌린 상태로 표시한다', () => {
    const html = render({ picked: true, onPick: () => {} })
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('data-swap-picked="true"')
  })
})
