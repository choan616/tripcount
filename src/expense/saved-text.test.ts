// 저장 알림 글 테스트 — 가게 이름 → 분류 이름 → '지출' 순으로 부르고 금액은 통화 표기대로
import { describe, expect, it } from 'vitest'
import { expenseSavedText } from './form.ts'

describe('저장 알림 글', () => {
  it('가게 이름이 있으면 가게로', () => {
    expect(expenseSavedText({ merchant: '라멘', amount: 1200, currency: 'JPY' }, '식비')).toMatch(/^라멘 .*1,200 저장했어요$/)
  })
  it('가게가 비면 분류, 분류도 없으면 지출', () => {
    expect(expenseSavedText({ merchant: '  ', amount: 1200, currency: 'JPY' }, '식비')).toMatch(/^식비 /)
    expect(expenseSavedText({ amount: 1200, currency: 'JPY' }, undefined)).toMatch(/^지출 /)
  })
})
