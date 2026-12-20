// 일정 줄 왼쪽 끌기 손잡이(D-121)와 밀면 나오는 수정·삭제(D-123)가 그려지는지 서버 렌더로 확인한다
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { ItemRow } from './ScheduleScreen.tsx'

const item: ScheduleItem = { id: 'a', tripId: 't1', date: '2027-01-21', title: '하버랜드', startTime: '13:00', order: 0 }

function render(handleProps: React.HTMLAttributes<HTMLElement> | undefined, live = true, open = false): string {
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
        onDelete: live ? () => {} : undefined,
        handleProps,
        dragProps: {},
        swipeProps: live ? (open ? { 'data-open': true } : {}) : undefined,
        onRevealActions: live ? () => {} : undefined,
      }),
    ),
  )
}

describe('일정 줄 끌기 손잡이', () => {
  it('왼쪽에 손잡이를 그린다', () => {
    const html = render({ onPointerDown: () => {} })
    expect(html).toContain('class="drag-handle"')
    expect(html.indexOf('drag-handle')).toBeLessThan(html.indexOf('timeline-time'))
  })
  it('끌 수 없는 곳(옆 날 미리보기)도 같은 모양으로 손잡이를 그린다', () => {
    expect(render(undefined, false)).toContain('class="drag-handle"')
  })
})

describe('일정 줄 밀어서 수정·삭제', () => {
  it('수정·삭제는 줄 앞면 뒤에 깔고, 앞면에는 연필·휴지통을 두지 않는다', () => {
    const html = render(undefined)
    const front = html.slice(html.indexOf('timeline-front'), html.indexOf('swipe-actions'))
    expect(front).not.toContain('하버랜드 수정')
    expect(front).not.toContain('하버랜드 삭제')
    expect(html).toContain('aria-label="하버랜드 수정"')
    expect(html).toContain('href="/trips/t1/schedule/a"')
    expect(html).toContain('aria-label="하버랜드 삭제"')
    expect(html.indexOf('swipe-edit')).toBeLessThan(html.indexOf('swipe-delete'))
  })
  it('줄 바깥에 같은 id 를 달아 열린 줄 안 누르기를 알아본다', () => {
    expect(render(undefined)).toContain('data-swipe-id="a"')
  })
  it('열린 줄은 앞면에 data-open 이 붙는다', () => {
    expect(render(undefined, true, true)).toMatch(/class="timeline-front" data-open="true"/)
    expect(render(undefined, true, false)).not.toContain('data-open')
  })
  it('옆 날 미리보기는 수정·삭제를 그리지 않는다', () => {
    expect(render(undefined, false)).not.toContain('swipe-actions')
  })
})
