// 두 단계 시트 렌더 테스트 — 접힘·펼침 상태가 손잡이와 시트 이름에 맞게 나오는지 서버 렌더로 본다 (D-95)
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { entryDate } from '../screens/ExpenseFormScreen.tsx'
import { BottomSheet } from './BottomSheet.tsx'

const render = (expanded: boolean): string =>
  renderToStaticMarkup(createElement(BottomSheet, { label: '지출 등록', expanded, onExpandedChange: () => {}, onClose: () => {}, children: createElement('p', null, '내용') }))

describe('두 단계 시트', () => {
  it('접혀 열리고 손잡이는 펼치기를 알린다', () => {
    const html = render(false)
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-label="지출 등록"')
    expect(html).toContain('class="bottom-sheet"')
    expect(html).toContain('aria-label="세부 입력 펼치기" aria-expanded="false"')
    expect(html).toContain('<p>내용</p>')
  })

  it('펼치면 is-expanded 가 붙고 손잡이는 접기를 알린다', () => {
    const html = render(true)
    expect(html).toContain('class="bottom-sheet is-expanded"')
    expect(html).toContain('aria-label="세부 입력 접기" aria-expanded="true"')
  })
})

describe('새 지출 기본 날짜', () => {
  it('날짜 칩이 날짜면 그 날, 아니면 오늘', () => {
    expect(entryDate('2027-01-21')).toBe('2027-01-21')
    expect(entryDate('outside')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(entryDate(undefined)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
