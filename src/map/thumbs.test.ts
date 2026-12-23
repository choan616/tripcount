// 찜한 장소 작은 지도 그림 담기 — 같은 곳(약 1m)은 같은 칸을 쓰고, 저장소를 못 쓰면 없음으로 본다 (D-144)
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PlaceThumb } from './PlaceThumb.tsx'
import { cachedThumb, dropOldThumbs, thumbKey } from './thumbs.ts'

describe('작은 지도 그림', () => {
  it('좌표를 소수 다섯째 자리로 묶는다', () => {
    expect(thumbKey(34.682601, 135.186701)).toBe('tripcount.placeThumb.v2:34.68260,135.18670')
    expect(thumbKey(34.6826, 135.1867)).toBe(thumbKey(34.682604, 135.186698))
  })
  it('지도 스타일을 바꾸면(D-149) 예전 그림만 지운다', () => {
    const store = new Map<string, string>([
      ['tripcount.placeThumb.v1:1.00000,2.00000', 'old'],
      ['tripcount.placeThumb.v2:1.00000,2.00000', 'new'],
      ['other', 'x'],
    ])
    const ls = {
      get length() {
        return store.size
      },
      key: (i: number) => [...store.keys()][i] ?? null,
      removeItem: (k: string) => void store.delete(k),
    }
    const g = globalThis as { localStorage?: unknown }
    const before = g.localStorage
    g.localStorage = ls
    try {
      dropOldThumbs()
    } finally {
      g.localStorage = before
    }
    expect([...store.keys()]).toEqual(['tripcount.placeThumb.v2:1.00000,2.00000', 'other'])
  })
  it('저장소가 없으면 담아 둔 그림이 없다고 본다', () => {
    expect(cachedThumb(34.68, 135.18)).toBeNull()
  })
  it('위치가 없는 장소는 빈 상자만, 위치가 있으면 가운데 핀을 얹는다', () => {
    expect(renderToStaticMarkup(createElement(PlaceThumb, { lat: undefined, lng: undefined }))).toBe('<span class="place-thumb is-empty" aria-hidden="true"></span>')
    expect(renderToStaticMarkup(createElement(PlaceThumb, { lat: 34.68, lng: 135.18 }))).toBe('<span class="place-thumb" aria-hidden="true"><span class="place-thumb-pin"></span></span>')
  })
  it('onOpen 을 주면 위치 있는 지도는 크게 보기 버튼, 위치가 없으면 그대로 빈 상자 (D-146)', () => {
    const open = (): void => undefined
    expect(renderToStaticMarkup(createElement(PlaceThumb, { lat: 34.68, lng: 135.18, onOpen: open, label: '포트타워' }))).toBe(
      '<button type="button" class="place-thumb" aria-label="포트타워 지도 크게 보기"><span class="place-thumb-pin"></span></button>',
    )
    expect(renderToStaticMarkup(createElement(PlaceThumb, { lat: undefined, lng: undefined, onOpen: open, label: 'x' }))).toBe('<span class="place-thumb is-empty" aria-hidden="true"></span>')
  })
})
