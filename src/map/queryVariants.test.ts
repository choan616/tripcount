// 검색어 바꿔 보기 고정 — 좌표 읽기, 끝말 빼기, 로마자·가타카나 되돌리기, 다시 찾을 말 목록 (D-126)
import { describe, expect, it } from 'vitest'
import { hangulToRomaji, parseCoords, retryQueries, romajiToKatakana, smartSearch, stripSuffix } from './queryVariants.ts'

describe('parseCoords', () => {
  it('구글·애플에서 복사한 위도, 경도를 읽는다', () => {
    expect(parseCoords('34.682627, 135.186724')).toEqual({ lat: 34.682627, lng: 135.186724 })
    expect(parseCoords('34.6826,135.1867')).toEqual({ lat: 34.6826, lng: 135.1867 })
    expect(parseCoords(' -33.8568 151.2153 ')).toEqual({ lat: -33.8568, lng: 151.2153 })
    expect(parseCoords('https://maps.apple.com/place?coordinate=34.6826,135.1867&name=x')).toEqual({ lat: 34.6826, lng: 135.1867 })
  })
  it('번지·이름·범위 밖 숫자는 좌표가 아니다', () => {
    expect(parseCoords('波止場町5-5')).toBeNull()
    expect(parseCoords('포트타워')).toBeNull()
    expect(parseCoords('34, 135')).toBeNull()
    expect(parseCoords('95.1, 135.2')).toBeNull()
  })
})

describe('stripSuffix', () => {
  it('가게 이름 끝 본점·점을 뗀다', () => {
    expect(stripSuffix('로바타 본점')).toBe('로바타')
    expect(stripSuffix('스타벅스산노미야점')).toBe('스타벅스산노미야')
    expect(stripSuffix('점')).toBeNull()
    expect(stripSuffix('메리켄 파크')).toBeNull()
  })
})

describe('hangulToRomaji', () => {
  it('한국어로 적은 일본 지명을 헵번식으로', () => {
    expect(hangulToRomaji('산노미야')).toBe('sannomiya')
    expect(hangulToRomaji('기타노')).toBe('kitano')
    expect(hangulToRomaji('이쿠타')).toBe('ikuta')
    expect(hangulToRomaji('고베')).toBe('kobe')
    expect(hangulToRomaji('나고야')).toBe('nagoya')
    expect(hangulToRomaji('메리켄')).toBe('meriken')
    expect(hangulToRomaji('시오야')).toBe('shioya')
    expect(hangulToRomaji('삿포로')).toBe('sapporo')
    expect(hangulToRomaji('후지')).toBe('fuji')
    expect(hangulToRomaji('쓰지')).toBe('tsuji')
    expect(hangulToRomaji('Kobe')).toBeNull()
  })
})

describe('romajiToKatakana', () => {
  it('로마자를 가타카나로, 못 바꾸면 null', () => {
    expect(romajiToKatakana('meriken')).toBe('メリケン')
    expect(romajiToKatakana('sannomiya')).toBe('サンノミヤ')
    expect(romajiToKatakana('sapporo')).toBe('サッポロ')
    expect(romajiToKatakana('xq')).toBeNull()
  })
})

describe('retryQueries', () => {
  it('끝말 빼기 → 로마자(일반 낱말은 영어) → 가타카나, 많아야 3개', () => {
    expect(retryQueries('이쿠타 신사')).toEqual(['ikuta shrine', 'イクタ'])
    expect(retryQueries('산노미야역')).toEqual(['sannomiya station', 'サンノミヤ'])
    expect(retryQueries('메리켄 파크')).toEqual(['meriken park', 'メリケン'])
    expect(retryQueries('로바타 본점')).toEqual(['로바타', 'robata', 'ロバタ'])
  })
  it('한글이 없으면 끝말 빼기만, 같은 말은 넣지 않는다', () => {
    expect(retryQueries('ポートタワー')).toEqual([])
    expect(retryQueries('Kobe Port Tower')).toEqual([])
  })
})

describe('smartSearch', () => {
  const hit = { name: '生田神社', address: '神戸市', lat: 34.69, lng: 135.19 }
  it('좌표면 검색하지 않는다', async () => {
    let calls = 0
    const got = await smartSearch(async () => (calls++, []), '34.69, 135.19', ['JP'], null)
    expect(got).toEqual({ kind: 'coords', point: { lat: 34.69, lng: 135.19 } })
    expect(calls).toBe(0)
  })
  it('처음 말로 나오면 다시 찾지 않는다', async () => {
    const asked: string[] = []
    const got = await smartSearch(async (q) => (asked.push(q), [hit]), '이쿠타 신사', ['JP'], null)
    expect(asked).toEqual(['이쿠타 신사'])
    expect(got).toMatchObject({ kind: 'places', usedQuery: '이쿠타 신사' })
  })
  it('없으면 바꾼 말로 차례로 찾고, 나온 말을 알려 준다', async () => {
    const asked: string[] = []
    const retried: string[] = []
    const got = await smartSearch(async (q) => (asked.push(q), q === 'イクタ' ? [hit] : []), '이쿠타 신사', ['JP'], null, (q) => retried.push(q))
    expect(asked).toEqual(['이쿠타 신사', 'ikuta shrine', 'イクタ'])
    expect(retried).toEqual(['ikuta shrine', 'イクタ'])
    expect(got).toEqual({ kind: 'places', results: [hit], usedQuery: 'イクタ', tried: asked })
  })
  it('끝까지 없으면 빈 결과와 시도한 말 목록', async () => {
    const got = await smartSearch(async () => [], '메리켄 파크', ['JP'], null)
    expect(got).toEqual({ kind: 'places', results: [], usedQuery: '메리켄 파크', tried: ['메리켄 파크', 'meriken park', 'メリケン'] })
  })
})
