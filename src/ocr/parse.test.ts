// 영수증 파서 단위 테스트 — 실제 영수증이 아니라 지어낸 텍스트만 쓴다 (D-29: 실제 영수증 파생 자료는 커밋하지 않는다)
import { describe, expect, it } from 'vitest'
import { COMMON_PACK, packForCountries } from './locale/index.ts'
import { amountTokens, normalizeLine, parseReceipt, toMinor } from './parse.ts'

const jp = packForCountries(['JP'])
const kr = packForCountries(['KR'])
const en = packForCountries(['US'])

describe('숫자 읽기', () => {
  it('jpn 모델이 ¥ 를 \\ 나 Y 로, 쉼표 앞뒤에 공백을 넣어 읽은 것을 고친다', () => {
    expect(normalizeLine('合 計 \\1 .529')).toBe('合 計 ¥1.529')
    expect(normalizeLine('(10% 対象 Y1, 058)')).toBe('(10% 対象 ¥1,058)')
    expect(normalizeLine('小計 \\4 360')).toBe('小計 ¥4,360')
    expect(normalizeLine('お預り 5、025')).toBe('お預り 5,025')
  })

  it('통화 지수에 맞춰 최소 단위로 바꾼다', () => {
    expect(toMinor('1.529', 0)).toBe(1529)
    expect(toMinor('1,529', 0)).toBe(1529)
    expect(toMinor('1529.00', 0)).toBe(1529)
    expect(toMinor('15.29', 0)).toBeNull()
    expect(toMinor('157.0', 2)).toBe(15700)
    expect(toMinor('325', 2)).toBe(32500)
    expect(toMinor('1,234.50', 2)).toBe(123450)
    expect(toMinor('1.234', 2)).toBe(123400)
  })

  it('날짜·시각·전화번호·바코드·수량·한 자리 숫자는 금액 후보에서 뺀다', () => {
    const amounts = (line: string, cur = 'JPY') => amountTokens(line, cur).map((t) => t.amount)
    expect(amounts('2026/03/14 19:33')).toEqual([])
    expect(amounts('TEL 03-1234-5678')).toEqual([])
    expect(amounts('4901234567890')).toEqual([])
    expect(amounts('点数 8 個')).toEqual([])
    expect(amounts('2 コ X 単 178 ¥356')).toEqual([178, 356])
  })
})

describe('합계 고르기', () => {
  it('합계 라벨 줄의 값을 고르고, 소계·세금·받은 돈·거스름돈 줄은 제외한다', () => {
    const text = ['テスト商店 新橋店', '2026年3月14日(土) 19:33', 'おにぎり ¥150', 'お茶 ¥130', '小計 ¥280', '消費税 ¥22', '合計 ¥302', 'お預り ¥1,000', 'お釣り ¥698'].join('\n')
    const p = parseReceipt(text, jp, { defaultCurrency: 'JPY' })
    expect(p.total).toEqual({ amount: 302, confidence: 'high' })
    expect(p.currency).toBe('JPY')
    expect(p.date).toEqual({ value: '2026-03-14', confidence: 'high' })
    expect(p.time).toBe('19:33')
    // jpn 모델이 글자 사이에 넣는 공백과 구분할 수 없어 한·중·일 글자 사이 공백은 지운다
    expect(p.merchant).toBe('テスト商店新橋店')
    expect(p.paymentMethod).toBe('cash')
  })

  it('합계 라벨을 못 읽어도 소계 + 세금, 받은 돈 − 거스름돈으로 합계를 찾는다', () => {
    const text = ['SAMPLE DELI', 'SANDWICH 8.50', 'COFFEE 3.00', 'SUBTOTAL 11.50', 'TAX 0.92', 'T0T#L 12.42', 'CASH 20.00', 'CHANGE 7.58'].join('\n')
    const p = parseReceipt(text, en, { defaultCurrency: 'USD' })
    expect(p.total?.amount).toBe(1242)
    expect(p.total?.confidence).toBe('high')
    expect(p.candidates[0]?.reasons).toContain('소계 + 세금')
  })

  it('라벨이 전부 깨지면 딱 떨어지는 값 − 다른 값과 소계로 짐작하되 신뢰도는 낮다', () => {
    const text = ['テスト薬局', '品物 ¥1,200', '品物 ¥3,160', '小計 ¥4,360', '語 。 ¥4 360', '¥10,000', '金 生 ¥5,640'].join('\n')
    const p = parseReceipt(text, jp, { defaultCurrency: 'JPY' })
    expect(p.total).toEqual({ amount: 4360, confidence: 'low' })
  })

  it('합계 라벨 다음 줄의 값은 후보로 올리되 높은 신뢰도의 근거로 치지 않는다', () => {
    const text = ['테스트 식당', '김밥 4,500', '라면 5,000', '합계', '9,500'].join('\n')
    const p = parseReceipt(text, kr, { defaultCurrency: 'KRW' })
    expect(p.total).toEqual({ amount: 9500, confidence: 'low' })
  })

  it('금액이 하나도 없으면 합계는 null 이다', () => {
    const p = parseReceipt('THANK YOU\nPLEASE COME AGAIN', en, { defaultCurrency: 'USD' })
    expect(p.total).toBeNull()
    expect(p.candidates).toEqual([])
  })

  it('후보는 서로 다른 값으로 최대 3개다', () => {
    const text = ['A 1,000', 'B 2,000', 'C 3,000', 'D 4,000', '합계 10,000'].join('\n')
    const p = parseReceipt(text, kr, { defaultCurrency: 'KRW' })
    expect(p.candidates).toHaveLength(3)
    expect(new Set(p.candidates.map((c) => c.amount)).size).toBe(3)
  })
})

describe('통화', () => {
  it('ISO 코드와 원·엔 표기로 통화를 정하고, 기호가 모호하면 여행 기본 통화를 따른다', () => {
    expect(parseReceipt('Total Amount MOP$157.0', COMMON_PACK, { defaultCurrency: 'HKD' }).currency).toBe('MOP')
    expect(parseReceipt('합계 12,000원', COMMON_PACK, { defaultCurrency: 'USD' }).currency).toBe('KRW')
    expect(parseReceipt('TOTAL $12.00', COMMON_PACK, { defaultCurrency: 'TWD' }).currency).toBe('TWD')
  })

  it('지수 2 통화에서 소수점이 없는 금액은 정수 금액이다', () => {
    const p = parseReceipt('牛肉麵 325\n總計 325', COMMON_PACK, { defaultCurrency: 'TWD' })
    expect(p.total?.amount).toBe(32500)
  })
})

describe('날짜', () => {
  it('연호 날짜를 서기로 바꾼다', () => {
    const p = parseReceipt('令和8年3月14日\n合計 ¥500', jp, { defaultCurrency: 'JPY' })
    expect(p.date?.value).toBe('2026-03-14')
  })

  it('월·일 순서가 모호하면 여행 기간 안의 것을 고른다', () => {
    const range = { from: '2026-04-01', to: '2026-04-10' }
    const p = parseReceipt('04/03/2026\nTOTAL 10.00', en, { defaultCurrency: 'USD', dateRange: range })
    expect(p.date).toEqual({ value: '2026-04-03', confidence: 'high' })
  })

  it('여행 기간 밖이면 연도를 잘못 읽은 것으로 보고 여행 연도로 바꾸되 신뢰도는 낮다', () => {
    const range = { from: '2026-03-10', to: '2026-03-20' }
    const p = parseReceipt('2029年03月14日\n合計 ¥500', jp, { defaultCurrency: 'JPY', dateRange: range })
    expect(p.date).toEqual({ value: '2026-03-14', confidence: 'low' })
  })

  it('없는 날짜(2월 30일)는 읽지 않는다', () => {
    expect(parseReceipt('2026.02.30\n합계 1,000', kr, { defaultCurrency: 'KRW' }).date).toBeNull()
  })
})

describe('결제수단', () => {
  it('카드 키워드가 있으면 카드, 받은 돈·현금 키워드만 있으면 현금이다', () => {
    expect(parseReceipt('합계 9,000\n신용카드 9,000\n일시불', kr, { defaultCurrency: 'KRW' }).paymentMethod).toBe('card')
    expect(parseReceipt('합계 9,000\n받은돈 10,000\n거스름돈 1,000', kr, { defaultCurrency: 'KRW' }).paymentMethod).toBe('cash')
    expect(parseReceipt('합계 9,000', kr, { defaultCurrency: 'KRW' }).paymentMethod).toBeNull()
  })
})
