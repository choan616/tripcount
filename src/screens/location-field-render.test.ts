// S4 위치 칸이 지도에서 고르기를 기본 버튼으로 두고, 찜한 장소 버튼은 열 수 있을 때만 보이는지 서버 렌더로 확인한다 (D-138)
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LocationField } from './LocationField.tsx'

const base = { query: '', countries: ['JP'], coords: null, onChange: () => {}, fallbackView: null }

describe('위치 칸', () => {
  it('지도에서 고르기가 기본 버튼이고 위치 찾기·지금 위치·쓴 위치 불러오기는 없다', () => {
    const html = renderToStaticMarkup(createElement(LocationField, base))
    expect(html).toContain('지도에서 고르기')
    expect(html).not.toContain('위치 찾기')
    expect(html).not.toContain('지금 위치')
    expect(html).not.toContain('쓴 위치 불러오기')
  })
  it('찜한 장소를 열 수 있으면 버튼을 보이고, 없으면 숨긴다', () => {
    expect(renderToStaticMarkup(createElement(LocationField, { ...base, onOpenSaved: () => {} }))).toContain('찜한 장소')
    expect(renderToStaticMarkup(createElement(LocationField, base))).not.toContain('찜한 장소')
  })
})
