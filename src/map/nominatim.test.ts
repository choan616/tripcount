// Nominatim 위치 찾기 고정 — 주소 만들기, 응답 → 후보, 같은 검색 다시 안 부르기, 1초 띄우기
import { describe, expect, it } from 'vitest'
import { createPlaceSearch, parseResults, searchUrl } from './nominatim.ts'

describe('searchUrl', () => {
  it('jsonv2·5개·여행 나라로 좁힌다', () => {
    const url = new URL(searchUrl(' 고베 하버랜드 ', ['JP', 'kr', 'other']))
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search')
    expect(url.searchParams.get('q')).toBe('고베 하버랜드')
    expect(url.searchParams.get('format')).toBe('jsonv2')
    expect(url.searchParams.get('limit')).toBe('5')
    expect(url.searchParams.get('countrycodes')).toBe('jp,kr')
  })
  it('여행 둘레를 viewbox 로 넘기되 bounded 는 주지 않는다(순서만 바뀌고 밖 결과도 나옴)', () => {
    const url = new URL(searchUrl('포트타워', ['JP'], [[134.88, 34.38], [135.48, 34.98]]))
    expect(url.searchParams.get('viewbox')).toBe('134.8800,34.3800,135.4800,34.9800')
    expect(url.searchParams.has('bounded')).toBe(false)
    expect(new URL(searchUrl('포트타워', ['JP'])).searchParams.has('viewbox')).toBe(false)
  })
  it('근처 분류 찾기는 bounded=1·개수를 넘긴다', () => {
    const url = new URL(searchUrl('[cafe]', ['JP'], [[135.18, 34.68], [135.2, 34.7]], { bounded: true, limit: 10 }))
    expect(url.searchParams.get('bounded')).toBe('1')
    expect(url.searchParams.get('limit')).toBe('10')
    expect(new URL(searchUrl('[cafe]', ['JP'], null, { bounded: true })).searchParams.has('bounded')).toBe(false)
  })
  it('나라가 없으면 countrycodes 를 빼고 찾는다', () => {
    expect(new URL(searchUrl('Kobe', [])).searchParams.has('countrycodes')).toBe(false)
  })
})

describe('parseResults', () => {
  it('문자열 좌표를 숫자로, 이름과 나머지 주소로 나눈다', () => {
    const got = parseResults([
      { lat: '34.6795', lon: '135.1860', name: '메리켄 파크', display_name: '메리켄 파크, 주오구, 고베시, 일본' },
      { lat: '34.69', lon: '135.19', name: '', display_name: '산노미야역, 고베시' },
    ])
    expect(got).toEqual([
      { name: '메리켄 파크', address: '주오구, 고베시, 일본', lat: 34.6795, lng: 135.186 },
      { name: '산노미야역', address: '고베시', lat: 34.69, lng: 135.19 },
    ])
  })
  it('좌표가 이상한 항목과 배열 아닌 응답은 버리고 5개까지만', () => {
    expect(parseResults({ error: 'x' })).toEqual([])
    expect(parseResults([{ lat: 'abc', lon: '1' }, { lat: '91', lon: '1' }, null])).toEqual([])
    const many = Array.from({ length: 8 }, (_, i) => ({ lat: String(i), lon: '1', name: `p${i}` }))
    expect(parseResults(many)).toHaveLength(5)
  })
})

describe('createPlaceSearch', () => {
  const ok = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 })
  it('같은 검색어는 다시 부르지 않고, 새 검색은 앞 요청과 1초를 띄운다', async () => {
    let clock = 0
    const calls: string[] = []
    const waits: number[] = []
    const search = createPlaceSearch({
      fetch: async (url) => {
        calls.push(url)
        return ok([{ lat: '1', lon: '2', name: 'a' }])
      },
      now: () => clock,
      sleep: async (ms) => {
        waits.push(ms)
        clock += ms
      },
    })
    await search('a', ['JP'])
    clock += 300
    await search('a', ['JP'])
    await search('b', ['JP'])
    expect(calls).toHaveLength(2)
    expect(waits).toEqual([700])
  })
  it('빈 검색어는 부르지 않고, 실패 응답은 오류로 알린다', async () => {
    let called = false
    const search = createPlaceSearch({
      fetch: async () => {
        called = true
        return new Response('', { status: 429 })
      },
      sleep: async () => {},
    })
    expect(await search('  ', [])).toEqual([])
    expect(called).toBe(false)
    await expect(search('x', [])).rejects.toThrow('429')
  })

  it('연결이 끊겨 던지면 한 번 더 해 보고, 또 실패하면 알아볼 말로 던진다', async () => {
    let calls = 0
    const flaky = createPlaceSearch({
      fetch: async () => {
        calls += 1
        if (calls === 1) throw new TypeError('Load failed')
        return Response.json([{ lat: '34.68', lon: '135.18', name: '고베 포트 타워', display_name: '고베 포트 타워, 고베' }])
      },
      sleep: async () => {},
    })
    expect((await flaky('포트 타워', ['JP']))[0]?.name).toBe('고베 포트 타워')
    expect(calls).toBe(2)

    const down = createPlaceSearch({
      fetch: async () => {
        throw new TypeError('Load failed')
      },
      sleep: async () => {},
    })
    await expect(down('x', [])).rejects.toThrow('검색 서버에 닿지 못했어요')
  })
})
