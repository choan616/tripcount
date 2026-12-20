// 검색어 바꿔 보기 고정 — 좌표 읽기, 끝말 빼기, 로마자·가타카나 되돌리기, 다시 찾을 말 목록 (D-126)
import { describe, expect, it } from 'vitest'
import { hangulToRomaji, isShortMapLink, parseCoords, parseMapPaste, placeNameFromMapLink, retryQueries, romajiToKatakana, smartSearch, stripSuffix } from './queryVariants.ts'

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

describe('구글 지도 긴 주소 (D-127)', () => {
  const long =
    'https://www.google.com/maps/place/%EA%B3%A0%EB%B2%A0+%ED%8F%AC%ED%8A%B8+%ED%83%80%EC%9B%8C/@34.6826278,135.1845354,17z/data=!3m1!4b1!4m6!3m5!1s0x60008e5e2a!8m2!3d34.6826278!4d135.1867241!16s%2Fm%2F02r'
  it('장소 자리 !3d·!4d 를 화면 가운데 @ 보다 먼저 읽는다', () => {
    expect(parseCoords(long)).toEqual({ lat: 34.6826278, lng: 135.1867241 })
  })
  it('장소 화면 주소에 !3d 가 없으면 @위도,경도', () => {
    expect(parseCoords('https://www.google.com/maps/place/Kobe/@34.6826,135.1845,15z')).toEqual({ lat: 34.6826, lng: 135.1845 })
  })
  it('검색·빈 지도 화면의 @(보고 있던 화면 가운데)는 장소로 읽지 않는다 (D-131)', () => {
    expect(parseCoords('https://www.google.com/maps/search/%E3%83%A9%E3%83%BC%E3%83%A1%E3%83%B3/@34.691861,135.1899059,16z?entry=ttu')).toBeNull()
    expect(parseCoords('https://www.google.com/maps/@34.6826,135.1845,15z')).toBeNull()
  })
  it('검색 주소의 인코딩된 쉼표(query=34.68%2C135.18)도 읽는다', () => {
    expect(parseCoords('https://www.google.com/maps/search/?api=1&query=34.6826%2C135.1867')).toEqual({ lat: 34.6826, lng: 135.1867 })
  })
  it('단축 링크는 좌표가 없고 단축 링크로 알아본다', () => {
    expect(parseCoords('https://maps.app.goo.gl/AbCdEf123')).toBeNull()
    expect(isShortMapLink('https://maps.app.goo.gl/AbCdEf123')).toBe(true)
    expect(isShortMapLink(' goo.gl/maps/xyz ')).toBe(true)
    expect(isShortMapLink(long)).toBe(false)
    expect(isShortMapLink('포트타워')).toBe(false)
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
  it('단축 링크면 검색하지 않고 알린다', async () => {
    let calls = 0
    expect(await smartSearch(async () => (calls++, []), 'https://maps.app.goo.gl/x1', ['JP'], null)).toEqual({ kind: 'shortLink' })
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

describe('장소 칸 구글 지도 주소 붙여넣기 (D-128)', () => {
  // choan 이 2026-12-20 보낸 실제 공유 주소(한글은 그대로, &amp; 도 그대로)
  const akafuji =
    'https://www.google.com/maps/place/고베+아카후지+본점+燕京ビル+2階+2+Chome-5-10+Kitanagasadori,+Chuo+Ward,+Kobe,+Hyogo+650-0012+일본/@34.691861,135.1899059,16z/data=!4m6!3m5!1s0x60008f55c887d767:0x89fc427315fcdacd!8m2!3d34.691861!4d135.1899059!16s%2Fg%2F11s58z98vc?utm_campaign=ml-sul&amp;g_ep=Eg1tbF8yMDI2MTIxNV8wIJvbDyoASAJQAg%3D%3D'
  it('좌표와 이름(주소·건물 뺀)을 꺼낸다', () => {
    expect(parseMapPaste(akafuji)).toMatchObject({ kind: 'coords', coords: { lat: 34.691861, lng: 135.1899059 }, name: '고베 아카후지 본점' })
  })
  it('인코딩된 이름도 풀고, 주소가 없는 이름은 그대로', () => {
    expect(placeNameFromMapLink('https://www.google.com/maps/place/%EA%B3%A0%EB%B2%A0+%ED%8F%AC%ED%8A%B8+%ED%83%80%EC%9B%8C/@34.68,135.18,17z')).toBe('고베 포트 타워')
    expect(placeNameFromMapLink('https://www.google.com/maps/place/Kobe+Port+Tower,+5-5+Hatobacho/@34.68,135.18,17z')).toBe('Kobe Port Tower')
    expect(placeNameFromMapLink('https://www.google.com/maps/@34.68,135.18,15z')).toBeNull()
  })
  it('구글 지도 주소가 아니거나 좌표가 없으면 null(보통 글로 붙는다)', () => {
    expect(parseMapPaste('메리켄 파크')).toBeNull()
    expect(parseMapPaste('34.68, 135.18')).toBeNull()
    expect(parseMapPaste('https://maps.app.goo.gl/AbC')).toMatchObject({ kind: 'short' })
  })
  it('장소 자리가 없는 구글 지도 주소는 위치를 넣지 않고 검색어만 알린다 (D-131)', () => {
    expect(parseMapPaste('https://www.google.com/maps/search/%E3%83%A9%E3%83%BC%E3%83%A1%E3%83%B3+%E4%B8%89%E5%AE%AE/@34.691861,135.1899059,16z')).toMatchObject({ kind: 'noPlace', name: 'ラーメン 三宮', url: 'google.com/maps/search/ラーメン+三宮/@34.69186…' })
    expect(parseMapPaste('https://www.google.com/maps/place/Somewhere')).toEqual({ kind: 'noPlace', name: null, url: 'google.com/maps/place/Somewhere' })
  })
  it('이름과 함께 복사된 주소도 찾는다 (D-130)', () => {
    expect(parseMapPaste(`고베 아카후지 본점\n${akafuji}`)).toMatchObject({ kind: 'coords', name: '고베 아카후지 본점' })
    expect(parseMapPaste('메리켄 https://www.google.com/maps/place/Meriken/@34.68,135.18,15z')).toEqual({ kind: 'coords', coords: { lat: 34.68, lng: 135.18 }, name: 'Meriken', url: 'google.com/maps/place/Meriken/@34.68,135…' })
  })
  it('단축 링크는 좌표 없이 알리고, 같이 복사된 글을 이름으로 (D-130)', () => {
    expect(parseMapPaste('https://maps.app.goo.gl/AbC')).toEqual({ kind: 'short', name: null })
    expect(parseMapPaste('고베 아카후지 본점\nhttps://maps.app.goo.gl/AbC')).toEqual({ kind: 'short', name: '고베 아카후지 본점' })
  })
})
