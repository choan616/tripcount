// 로캘 팩 스키마와 교차 검사 고정 — 통과해야 하는 팩 하나와 막아야 하는 경우들
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Ajv from 'ajv'
import { describe, expect, it } from 'vitest'
import { crossCheck } from './validate-data.ts'

const schema = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'src', 'ocr', 'locale', 'schema.json'), 'utf8'),
) as object
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema)

/** 스키마를 만족하는 최소 팩. data-writer 가 참고할 형태다 */
const kr = {
  id: 'kr',
  name: '한국',
  countries: ['KR'],
  ocrLangs: ['kor', 'eng'],
  number: { groupSeparator: ',', decimalSeparator: '' },
  currencies: [{ code: 'KRW', symbols: ['₩', '원'] }],
  totalKeywords: ['합계', '총액', '결제금액'],
  excludeKeywords: ['받은돈', '거스름돈', '부가세'],
  tax: { mode: 'included' },
  tip: { present: false },
  dateFormats: ['YYYY-MM-DD', 'YYYY.MM.DD'],
  paymentKeywords: { cash: ['현금'], card: ['카드', '신용'] },
}

describe('로캘 팩 스키마', () => {
  it('최소 팩을 통과시킨다', () => {
    expect(validate(kr), JSON.stringify(validate.errors)).toBe(true)
  })

  it('모르는 필드를 막는다', () => {
    expect(validate({ ...kr, totalKeyword: ['합계'] })).toBe(false)
  })

  it('필수 필드가 빠지면 막는다', () => {
    const { totalKeywords: _omit, ...rest } = kr
    expect(validate(rest)).toBe(false)
  })

  it('나라 코드는 대문자 두 자리만 받는다', () => {
    expect(validate({ ...kr, countries: ['kr'] })).toBe(false)
    expect(validate({ ...kr, countries: ['KOR'] })).toBe(false)
  })

  it('소수 자릿수는 팩에 두지 않는다 — 통화 코드 표가 정한다 (D-28)', () => {
    expect(validate({ ...kr, number: { ...kr.number, decimalDigits: 0 } })).toBe(false)
  })

  it('세금 방식은 세 값 중 하나다', () => {
    expect(validate({ ...kr, tax: { mode: 'vat' } })).toBe(false)
    for (const mode of ['included', 'excluded', 'mixed']) {
      expect(validate({ ...kr, tax: { mode } }), mode).toBe(true)
    }
  })
})

describe('crossCheck', () => {
  it('문제가 없으면 빈 배열이다', () => {
    expect(crossCheck([{ file: 'kr.json', json: kr }])).toEqual([])
  })

  it('id 와 파일명이 다르면 잡는다', () => {
    expect(crossCheck([{ file: 'korea.json', json: kr }])).toHaveLength(1)
  })

  it('한 나라를 두 팩이 맡으면 잡는다', () => {
    const errors = crossCheck([
      { file: 'kr.json', json: kr },
      { file: 'kr2.json', json: { ...kr, id: 'kr2' } },
    ])
    expect(errors.some((e) => e.includes('KR'))).toBe(true)
  })
})
