// S4 위치 칸의 '쓴 위치 불러오기'(D-80)가 쓴 위치가 있을 때만 보이는지 서버 렌더로 확인한다
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LocationField } from './LocationField.tsx'

const base = { query: '', countries: ['JP'], coords: null, onChange: () => {}, fallbackView: null }
const hotel = { name: '고베 호텔', place: '고베 호텔', coords: { lat: 34.69, lng: 135.19 }, date: '2027-01-20', title: '호텔 체크인' }

describe('쓴 위치 불러오기', () => {
  it('쓴 위치가 있으면 버튼을 보인다', () => {
    expect(renderToStaticMarkup(createElement(LocationField, { ...base, known: [hotel], onPickKnown: () => {} }))).toContain('쓴 위치 불러오기')
  })
  it('쓴 위치가 없으면 숨긴다', () => {
    expect(renderToStaticMarkup(createElement(LocationField, { ...base, known: [], onPickKnown: () => {} }))).not.toContain('쓴 위치 불러오기')
  })
})
