// 가로 일정 카드(D-153) 앞뒤 면이 적은 칸만 그리는지, 돌려 그릴 때 손가락 방향과 CSS 조건이 맞는지 확인한다
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { DeckCard } from '../schedule/deck.ts'
import { ROTATED_QUERY, toCardDelta } from '../ui/useDeckSwipe.ts'
import { DeckBack, DeckFront } from './ScheduleDeck.tsx'

const full: DeckCard = {
  item: { id: 'a', tripId: 't1', date: '2027-01-21', order: 0, title: '기타노이진칸', startTime: '13:30', endTime: '16:00', place: '우로코의 집', transit: '시티 루프 버스', tips: '위에서 아래로', memo: '이진칸 네 곳', lat: 34.7, lng: 135.19 },
  pin: 4,
  indexInDay: 3,
  dayCount: 7,
}
const bare: DeckCard = { item: { id: 'b', tripId: 't1', date: '2027-01-21', order: 1, title: '저녁' }, pin: undefined, indexInDay: 0, dayCount: 1 }
const back = (card: DeckCard): string => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(DeckBack, { card, tripId: 't1' })))

describe('카드 앞뒤 면', () => {
  it('앞면은 시간·행선지·개요·교통편·지도와 출처, 알아 둘 것은 뒷면에만', () => {
    const html = renderToStaticMarkup(createElement(DeckFront, { card: full }))
    for (const text of ['13:30 – 16:00', '기타노이진칸', '우로코의 집', '이진칸 네 곳', '시티 루프 버스', 'deck-map', '© OpenStreetMap']) expect(html).toContain(text)
    expect(html).not.toContain('위에서 아래로')
    for (const text of ['교통편', '시티 루프 버스', '알아 둘 것', '위에서 아래로', '자세한 설명', '이진칸 네 곳']) expect(back(full)).toContain(text)
  })
  it('비운 칸과 위치 없는 지도는 그리지 않고, 뒷면이 비면 적으러 가는 길을 둔다', () => {
    const html = renderToStaticMarkup(createElement(DeckFront, { card: bare }))
    for (const cls of ['deck-time', 'deck-place', 'deck-memo', 'deck-transit', 'deck-map']) expect(html).not.toContain(cls)
    expect(back(bare)).toContain('/trips/t1/schedule/b')
    expect(back(full)).not.toContain('/trips/t1/schedule/a')
  })
})

describe('돌려 그리기', () => {
  it('세로로 든 폰에서는 화면 위로 미는 것이 카드에서 왼쪽(다음)으로 미는 것이다', () => {
    expect(toCardDelta(0, -80, true)).toEqual({ x: -80, y: 0 })
    expect(toCardDelta(30, 0, true)).toEqual({ x: 0, y: -30 })
    expect(toCardDelta(-80, 5, false)).toEqual({ x: -80, y: 5 })
  })
  it('CSS 가 돌리는 조건과 손가락을 돌려 보는 조건이 같다', () => {
    const css = readFileSync(new URL('../styles/screens.css', import.meta.url), 'utf8')
    const at = css.indexOf(`@media ${ROTATED_QUERY} {`)
    expect(at).toBeGreaterThan(0)
    expect(css.slice(at, at + 400)).toContain('rotate(90deg)')
  })
})
