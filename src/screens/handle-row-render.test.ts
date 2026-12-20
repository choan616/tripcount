// 일정 줄 끌기는 제목 영역에서만(D-132, 손잡이 뺌) 걸리고, 밀면 나오는 수정·삭제(D-123)가 그려지는지 서버 렌더로 확인한다
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { ScheduleItem } from '../db/schema.ts'
import { ItemRow } from './ScheduleScreen.tsx'

const item: ScheduleItem = { id: 'a', tripId: 't1', date: '2027-01-21', title: '하버랜드', startTime: '13:00', order: 0 }

type DragProps = React.HTMLAttributes<HTMLElement> & { 'data-dragging'?: boolean }

function render(dragProps: DragProps | undefined, live = true, open = false): string {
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
        dragProps: dragProps ?? {},
        swipeProps: live ? (open ? { 'data-open': true } : {}) : undefined,
        onRevealActions: live ? () => {} : undefined,
      }),
    ),
  )
}

describe('일정 줄 끌기 자리', () => {
  it('왼쪽 손잡이는 없다', () => {
    expect(render({})).not.toContain('drag-handle')
    expect(render(undefined, false)).not.toContain('drag-handle')
  })
  it('끌기 손가락 처리는 제목 영역(timeline-main)에만 붙는다', () => {
    const html = render({ id: 'drag-here' })
    expect(html).toMatch(/<a [^>]*class="timeline-main"[^>]*id="drag-here"/)
    expect(html.match(/drag-here/g)).toHaveLength(1)
  })
  it('끄는 중 표시는 줄 전체에 둔다', () => {
    const html = render({ id: 'drag-here', 'data-dragging': true })
    expect(html).toMatch(/<li class="timeline-row"[^>]*data-dragging="true"/)
    expect(html).not.toMatch(/class="timeline-main"[^>]*data-dragging/)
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
