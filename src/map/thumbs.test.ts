// 찜한 장소 작은 지도 그림 담기 — 같은 곳(약 1m)은 같은 칸을 쓰고, 저장소를 못 쓰면 없음으로 본다 (D-144)
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PlaceThumb } from './PlaceThumb.tsx'
import { cachedThumb, thumbKey } from './thumbs.ts'

describe('작은 지도 그림', () => {
  it('좌표를 소수 다섯째 자리로 묶는다', () => {
    expect(thumbKey(34.682601, 135.186701)).toBe('tripcount.placeThumb.v1:34.68260,135.18670')
    expect(thumbKey(34.6826, 135.1867)).toBe(thumbKey(34.682604, 135.186698))
  })
  it('저장소가 없으면 담아 둔 그림이 없다고 본다', () => {
    expect(cachedThumb(34.68, 135.18)).toBeNull()
  })
  it('위치가 없는 장소는 빈 상자만, 위치가 있으면 가운데 핀을 얹는다', () => {
    expect(renderToStaticMarkup(createElement(PlaceThumb, { lat: undefined, lng: undefined }))).toBe('<span class="place-thumb is-empty" aria-hidden="true"></span>')
    expect(renderToStaticMarkup(createElement(PlaceThumb, { lat: 34.68, lng: 135.18 }))).toBe('<span class="place-thumb" aria-hidden="true"><span class="place-thumb-pin"></span></span>')
  })
})
