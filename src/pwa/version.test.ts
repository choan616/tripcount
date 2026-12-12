// version.json 비교 고정 — 받기 실패는 안내하지 않고, 번호가 다를 때만 새 버전으로 본다
import { describe, expect, it } from 'vitest'
import { CURRENT_BUILD, fetchDeployedBuild, isOutdated, withTimeout } from './version.ts'

function reply(ok: boolean, body: unknown) {
  return async () => ({ ok, json: async () => body })
}

describe('fetchDeployedBuild', () => {
  it('build 문자열을 꺼내고, 주소에 시각을 붙여 캐시를 피한다', async () => {
    let asked = ''
    let init: RequestInit | undefined
    const build = await fetchDeployedBuild('/tripcount/', async (url, i) => {
      asked = url
      init = i
      return { ok: true, json: async () => ({ build: 'abc123' }) }
    }, 42)
    expect(build).toBe('abc123')
    expect(asked).toBe('/tripcount/version.json?t=42')
    expect(init?.cache).toBe('no-store')
  })

  it('404·깨진 내용·네트워크 오류는 undefined', async () => {
    expect(await fetchDeployedBuild('/', reply(false, { build: 'x' }))).toBeUndefined()
    expect(await fetchDeployedBuild('/', reply(true, null))).toBeUndefined()
    expect(await fetchDeployedBuild('/', reply(true, { build: 3 }))).toBeUndefined()
    expect(await fetchDeployedBuild('/', reply(true, { build: '' }))).toBeUndefined()
    expect(await fetchDeployedBuild('/', async () => { throw new TypeError('offline') })).toBeUndefined()
    expect(await fetchDeployedBuild('/', async () => ({ ok: true, json: async () => { throw new SyntaxError('bad') } }))).toBeUndefined()
  })
})

describe('isOutdated', () => {
  it('번호가 다를 때만 새 버전', () => {
    expect(isOutdated('a', 'b')).toBe(true)
    expect(isOutdated('a', 'a')).toBe(false)
    expect(isOutdated('a', undefined)).toBe(false)
  })

  it('테스트에서도 빌드 번호가 박힌다', () => {
    expect(CURRENT_BUILD).not.toBe('')
  })
})

describe('withTimeout', () => {
  it('끝나지 않는 약속도 시간이 되면 넘어간다', async () => {
    let fire: (() => void) | undefined
    const waiting = withTimeout(new Promise(() => undefined), 8000, (fn) => { fire = fn })
    let passed = false
    void waiting.then(() => { passed = true })
    await Promise.resolve()
    expect(passed).toBe(false)
    fire?.()
    await waiting
    expect(passed).toBe(true)
  })

  it('먼저 끝나거나 실패해도 넘어간다', async () => {
    const never = (): void => undefined
    await withTimeout(Promise.resolve(), 8000, never)
    await withTimeout(Promise.reject(new Error('x')), 8000, never)
  })
})
