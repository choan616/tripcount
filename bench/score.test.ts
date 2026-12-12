// 측정 채점 고정 — 합계·날짜 적중 판정과 truth.csv 읽기
import { describe, expect, it } from 'vitest'
import {
  dateCandidates,
  dateTokens,
  numberTokens,
  parseCsv,
  readTruth,
  score,
  totalCandidates,
  type Truth,
} from './score.ts'

const truth: Truth = {
  id: 'jp-lawson-02',
  total: 842,
  currency: 'JPY',
  date: '2026-12-18',
  time: '14:32',
  merchant: 'ローソン 難波店',
  payment: 'cash',
}

describe('numberTokens', () => {
  it('구분 기호와 공백을 뗀다', () => {
    expect([...numberTokens('合計 ¥8, 420')]).toContain('8420')
    expect([...numberTokens('TOTAL 12.75')]).toContain('1275')
  })

  it('앞의 0 을 뗀다', () => {
    expect([...numberTokens('0842')]).toEqual(['842'])
  })

  it('하이픈으로 끊긴 숫자는 따로 센다', () => {
    expect([...numberTokens('02-1234-5678')]).toEqual(['02', '1234', '5678'].map((v) => v.replace(/^0+(?=\d)/, '')))
  })
})

describe('dateCandidates', () => {
  it('YYYYMMDD·YYMMDD 와 일·월이 먼저 오는 8자리를 준다', () => {
    expect(dateCandidates('2026-12-18')).toEqual(['20261218', '261218', '18122026', '12182026'])
  })

  it('MMDD 는 주지 않는다 — 네 자리는 우연히 맞는 일이 잦다', () => {
    expect(dateCandidates('2026-12-18')).not.toContain('1218')
  })

  it('날짜가 아니면 빈 배열이다', () => {
    expect(dateCandidates('')).toEqual([])
    expect(dateCandidates('2026-12')).toEqual([])
  })
})

describe('dateTokens', () => {
  it('날짜 구분 기호로만 잇고 줄·공백에서 끊는다', () => {
    expect(dateTokens('2026-12-18 14:32\nTEL 03-1234')).toEqual(['20261218', '14', '32', '031234'])
  })

  it('年月日 표기를 하나로 본다', () => {
    expect(dateTokens('2026年12月18日(金)')).toEqual(['20261218'])
  })

  it('0 을 생략한 월·일은 채운 값도 낸다', () => {
    expect(dateTokens('2023年 8月 6日(日) 19:33')).toContain('20230806')
    expect(dateTokens('2026/1/14 下午 06:04')).toContain('20260114')
  })
})

describe('totalCandidates', () => {
  it('소수 자릿수가 없는 통화는 그대로다', () => {
    expect(totalCandidates(1529, 'JPY')).toEqual(['1529'])
    expect(totalCandidates(14900, 'KRW')).toEqual(['14900'])
  })

  it('끝의 0 을 덜 찍은 표기도 맞게 본다', () => {
    expect(totalCandidates(32500, 'TWD')).toEqual(['32500', '3250', '325'])
    expect(totalCandidates(1275, 'USD')).toEqual(['1275'])
  })
})

describe('score', () => {
  it('합계가 쉼표 표기로 있어도 찾는다', () => {
    expect(score(truth, '合計 ¥842\n現金 1,000').totalHit).toBe(true)
  })

  it('합계가 없으면 못 찾는다', () => {
    expect(score(truth, '合計 ¥1,000').totalHit).toBe(false)
  })

  it('구분 기호로 끊긴 날짜도 찾는다', () => {
    // 숫자 토큰으로만 보면 2026·12·18 로 쪼개져 안 맞는다 (2026-12-11 실측에서 잡은 버그)
    expect(score(truth, '2026-12-18 14:32').dateHit).toBe(true)
    expect(score(truth, '2026/12/18').dateHit).toBe(true)
    expect(score(truth, '2026年12月18日').dateHit).toBe(true)
    expect(score(truth, '26.12.18').dateHit).toBe(true)
  })

  it('기호 앞뒤에 OCR 이 끼운 공백은 봐준다', () => {
    expect(score(truth, '2026 - 12 - 18').dateHit).toBe(true)
    expect(score(truth, '2026 年 12 月 18 日').dateHit).toBe(true)
  })

  it('줄이 다른 숫자 둘을 이어 날짜로 보지 않는다', () => {
    // 전체 숫자를 한 줄로 이으면 `12261218` 안에 `261218` 이 걸린다
    expect(score(truth, '合計 1,226\n12 18').dateHit).toBe(false)
    expect(score(truth, '2026\n1218').dateHit).toBe(false)
  })

  it('공백으로만 떨어진 숫자 둘을 이어 날짜로 보지 않는다', () => {
    expect(score(truth, 'No.1226 1218').dateHit).toBe(false)
    expect(score(truth, '20 261218').dateHit).toBe(true) // 토큰 하나가 그대로 YYMMDD 면 맞다
  })

  it('긴 숫자 토큰 속에 날짜가 묻혀 있어도 적중으로 치지 않는다', () => {
    expect(score(truth, 'TEL 03-2612-1890').dateHit).toBe(false)
    expect(score(truth, 'No. 0012612189').dateHit).toBe(false)
  })

  it('일이 먼저 오는 날짜를 찾는다', () => {
    expect(score(truth, '18/12/2026').dateHit).toBe(true)
  })

  it('소수 통화 합계를 정수·한 자리 소수 표기로도 찾는다', () => {
    const twd: Truth = { ...truth, total: 32500, currency: 'TWD' }
    expect(score(twd, '合 計: 325 元').totalHit).toBe(true)
    expect(score({ ...truth, total: 15700, currency: 'MOP' }, 'Total Amount MOP$157.0').totalHit).toBe(true)
    expect(score({ ...truth, total: 1275, currency: 'USD' }, 'TOTAL 12.7').totalHit).toBe(false)
  })

  it('다른 날짜는 못 찾는다', () => {
    expect(score(truth, '2026-12-19').dateHit).toBe(false)
  })

  it('가게명은 공백을 무시하고 본다', () => {
    expect(score(truth, 'ローソン難波店').merchantHit).toBe(true)
    expect(score(truth, 'セブン-イレブン').merchantHit).toBe(false)
  })

  it('가게명의 전각·반각 차이는 무시한다', () => {
    expect(score({ ...truth, merchant: '松山大街道2丁目店' }, '松山大街道２丁目店').merchantHit).toBe(true)
  })

  it('정답이 없으면 모두 ×다', () => {
    expect(score(undefined, '合計 ¥842')).toEqual({ totalHit: false, dateHit: false, merchantHit: false })
  })
})

describe('readTruth', () => {
  it('따옴표 안의 쉼표를 지키고 주석·빈 줄을 건너뛴다', () => {
    const rows = readTruth(
      'id,total,currency,date,time,merchant,payment\n' +
        '# 주석\n\n' +
        'en-cafe-01,1275,USD,2026-10-02,09:12,"Blue Bottle, Mission",card\n',
    )
    expect(rows.size).toBe(1)
    expect(rows.get('en-cafe-01')).toEqual({
      id: 'en-cafe-01',
      total: 1275,
      currency: 'USD',
      date: '2026-10-02',
      time: '09:12',
      merchant: 'Blue Bottle, Mission',
      payment: 'card',
    })
  })

  it('파일이 없으면 빈 지도다', () => {
    expect(readTruth(undefined).size).toBe(0)
  })

  it('열 순서가 바뀌어도 이름으로 읽는다', () => {
    const rows = readTruth('merchant,id,total\nCU,kr-cu-01,4800\n')
    expect(rows.get('kr-cu-01')).toMatchObject({ total: 4800, merchant: 'CU' })
  })
})

describe('parseCsv', () => {
  it('따옴표 두 개는 따옴표 하나다', () => {
    expect(parseCsv('a,"b""c",d')).toEqual([['a', 'b"c', 'd']])
  })
})
