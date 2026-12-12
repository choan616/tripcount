// 영역 지정 재인식 결과 해석 테스트 — 지어낸 한 줄로 확인한다
import { expect, it } from 'vitest'
import { packForCountries } from '../ocr/locale/index.ts'
import { readRegionValue } from './region.ts'

const jp = packForCountries(['JP'])

it('금액 영역은 가장 큰 숫자를 그 통화의 입력 표기로 돌려준다', () => {
  expect(readRegionValue('amount', '¥1.529', 'JPY', jp)).toEqual({ display: '1529', patch: { amount: '1529' } })
  expect(readRegionValue('amount', 'MOP 157.00', 'MOP', jp)?.patch.amount).toBe('157.00')
  expect(readRegionValue('amount', '...', 'JPY', jp)).toBeNull()
})

it('날짜 영역은 날짜와 시각을 함께 채운다', () => {
  expect(readRegionValue('date', '2026年3月14日(土) 19:33', 'JPY', jp)?.patch).toEqual({ date: '2026-03-14', time: '19:33' })
})

it('가게 영역은 한·중·일 글자 사이 공백을 지운다', () => {
  expect(readRegionValue('merchant', 'テスト 商店 新橋 店', 'JPY', jp)?.patch.merchant).toBe('テスト商店新橋店')
})
