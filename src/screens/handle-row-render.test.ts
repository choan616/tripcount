// 일정 줄 왼쪽 끌기 손잡이(D-121)가 그려지고, 줄의 편집·지우기는 그대로인지 서버 렌더로 확인한다
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { ItemRow } from './ScheduleScreen.tsx'

const item: ScheduleItem = { id: 'a', tripId: 't1', date: '2027-01-21', title: '하버랜드', startTime: '13:00', order: 0 }

function render(handleProps: React.HTMLAttributes<HTMLElement> | undefined): string {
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
        handleProps,
        dragProps: {},
      }),
    ),
  )
}

describe('일정 줄 끌기 손잡이', () => {
  it('왼쪽에 손잡이를 그리고 편집·지우기 버튼은 그대로 둔다', () => {
    const html = render({ onPointerDown: () => {} })
    expect(html).toContain('class="drag-handle"')
    expect(html.indexOf('drag-handle')).toBeLessThan(html.indexOf('timeline-time'))
    expect(html).toContain('하버랜드 편집')
    expect(html).toContain('하버랜드 지우기')
  })
  it('끌 수 없는 곳(옆 날 미리보기)도 같은 모양으로 손잡이를 그린다', () => {
    expect(render(undefined)).toContain('class="drag-handle"')
  })
})
