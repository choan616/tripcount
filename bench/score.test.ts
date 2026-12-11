// 측정 채점 고정 — 합계·날짜 적중 판정과 truth.csv 읽기
import { describe, expect, it } from 'vitest'
import { dateCandidates, numberTokens, parseCsv, readTruth, score, type Truth } from './score.ts'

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
  it('YYYYMMDD 와 YYMMDD 를 준다', () => {
    expect(dateCandidates('2026-12-18')).toEqual(['20261218', '261218'])
  })

  it('MMDD 는 주지 않는다 — 네 자리는 우연히 맞는 일이 잦다', () => {
    expect(dateCandidates('2026-12-18')).not.toContain('1218')
  })

  it('날짜가 아니면 빈 배열이다', () => {
    expect(dateCandidates('')).toEqual([])
    expect(dateCandidates('2026-12')).toEqual([])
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

  it('다른 날짜는 못 찾는다', () => {
    expect(score(truth, '2026-12-19').dateHit).toBe(false)
  })

  it('가게명은 공백을 무시하고 본다', () => {
    expect(score(truth, 'ローソン難波店').merchantHit).toBe(true)
    expect(score(truth, 'セブン-イレブン').merchantHit).toBe(false)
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
