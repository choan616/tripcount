// version.json 비교 고정 — 받기 실패는 안내하지 않고, 번호가 다를 때만 새 버전으로 본다
import { describe, expect, it } from 'vitest'
import { CURRENT, fetchDeployedBuild, isOutdated, shortBuild, withTimeout } from './version.ts'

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
      return { ok: true, json: async () => ({ build: 'abc123', time: '2026-12-12T07:00:00.000Z' }) }
    }, 42)
    expect(build).toEqual({ build: 'abc123', time: '2026-12-12T07:00:00.000Z' })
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
  const current = { build: 'b2', time: '2026-12-12T07:00:00.000Z' }
  it('번호가 다르고 더 늦게 빌드된 것만 새 버전', () => {
    expect(isOutdated(current, { build: 'b3', time: '2026-12-12T07:30:00.000Z' })).toBe(true)
    expect(isOutdated(current, { build: 'b2', time: '2026-12-12T07:30:00.000Z' })).toBe(false)
    expect(isOutdated(current, undefined)).toBe(false)
  })
  it('CDN 이 옛 version.json 을 주면 안내하지 않는다', () => {
    expect(isOutdated(current, { build: 'b1', time: '2026-12-12T06:00:00.000Z' })).toBe(false)
    expect(isOutdated(current, { build: 'b1' })).toBe(false)
  })
  it('테스트에서도 빌드 번호·시각이 박힌다', () => {
    expect(CURRENT.build).not.toBe('')
    expect(CURRENT.time).toMatch(/^\d{4}-/)
  })
})

describe('shortBuild', () => {
  it('커밋 번호는 7자리로 줄이고 그 밖은 그대로', () => {
    expect(shortBuild('01801a8abcde')).toBe('01801a8')
    expect(shortBuild('2026-12-12T07:00:00.000Z')).toBe('2026-12-12T07:00:00.000Z')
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
