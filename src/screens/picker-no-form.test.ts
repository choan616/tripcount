// 지도에서 고르기가 일정 편집 form 안에 form 을 다시 두지 않는지 고정한다 — 안쪽 form 의 제출이 바깥 저장까지 눌렀다 (D-129)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const source = readFileSync(new URL('./LocationField.tsx', import.meta.url), 'utf8')

describe('지도에서 고르기', () => {
  it('form 요소를 쓰지 않는다', () => {
    expect(source).not.toMatch(/<form[\s>]/)
  })
  it('body 로 포털해 일정 편집 form 바깥에 그린다', () => {
    expect(source).toContain('createPortal(')
    expect(source).toContain('document.body')
  })
  it('검색 칸 엔터는 기본 동작(바깥 form 제출)을 막는다', () => {
    expect(source).toMatch(/key !== 'Enter'[\s\S]{0,40}e\.preventDefault\(\)/)
  })
})
