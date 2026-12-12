// 공유 병합 규칙 테스트 — 나중 수정 우선, 지운 표시, 순서 무관, 늦은 시계, 분류는 지우지 않음
import { describe, expect, it } from 'vitest'
import {
  fingerprint,
  localEntries,
  maxClock,
  mergeEntries,
  nextClock,
  sameEntries,
  stableStringify,
  toBase,
  type Entries,
  type LocalRecord,
} from './merge.ts'

const rec = (id: string, data: unknown, kind: LocalRecord['kind'] = 'expense'): LocalRecord => ({ kind, id, data })

describe('지문', () => {
  it('키 순서가 달라도 같은 지문이다', () => {
    expect(stableStringify({ b: 1, a: [1, { y: 2, x: 1 }] })).toBe(stableStringify({ a: [1, { x: 1, y: 2 }], b: 1 }))
    expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 }))
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }))
  })

  it('undefined 칸은 없는 칸과 같다', () => {
    expect(fingerprint({ a: 1, memo: undefined })).toBe(fingerprint({ a: 1 }))
  })
})

describe('localEntries', () => {
  it('맞춘 뒤 그대로인 기록은 옛 꼬리표, 바뀐 기록은 새 꼬리표', () => {
    const first = localEntries([rec('e1', { amount: 100 }), rec('e2', { amount: 200 })], {}, 10, 'A')
    const base = toBase(first)
    const next = localEntries([rec('e1', { amount: 100 }), rec('e2', { amount: 250 })], base, 20, 'A')
    expect(next['expense:e1']).toMatchObject({ t: 10, d: 'A' })
    expect(next['expense:e2']).toMatchObject({ t: 20, d: 'A', data: { amount: 250 } })
  })

  it('맞춘 뒤 사라진 기록은 지운 표시가 된다. 분류는 예외다', () => {
    const base = toBase(localEntries([rec('e1', { a: 1 }), rec('c1', { name: '술' }, 'category')], {}, 10, 'A'))
    const next = localEntries([], base, 20, 'A')
    expect(next['expense:e1']).toEqual({ kind: 'expense', id: 'e1', t: 20, d: 'A', deleted: true })
    expect(next['category:c1']).toBeUndefined()
  })

  it('이미 지운 표시는 꼬리표를 그대로 둔다', () => {
    const base = { 'expense:e1': { t: 5, d: 'B', deleted: true as const } }
    expect(localEntries([], base, 20, 'A')['expense:e1']).toMatchObject({ t: 5, d: 'B', deleted: true })
  })
})

describe('mergeEntries', () => {
  const a: Entries = {
    'expense:e1': { kind: 'expense', id: 'e1', t: 10, d: 'A', data: { amount: 1 } },
    'expense:e2': { kind: 'expense', id: 'e2', t: 30, d: 'A', deleted: true },
  }
  const b: Entries = {
    'expense:e1': { kind: 'expense', id: 'e1', t: 20, d: 'B', data: { amount: 2 } },
    'expense:e2': { kind: 'expense', id: 'e2', t: 25, d: 'B', data: { amount: 9 } },
    'expense:e3': { kind: 'expense', id: 'e3', t: 5, d: 'B', data: { amount: 3 } },
  }

  it('키마다 나중 것을 고르고, 지운 표시도 나중이면 이긴다', () => {
    const m = mergeEntries(a, b)
    expect(m['expense:e1']!.data).toEqual({ amount: 2 })
    expect(m['expense:e2']!.deleted).toBe(true)
    expect(m['expense:e3']!.data).toEqual({ amount: 3 })
  })

  it('순서를 바꿔도, 두 번 합쳐도 같다', () => {
    expect(mergeEntries(a, b)).toEqual(mergeEntries(b, a))
    expect(mergeEntries(mergeEntries(a, b), b)).toEqual(mergeEntries(a, b))
  })

  it('시각이 같으면 기기 id 로 정해 두 기기가 같은 답을 낸다', () => {
    const x: Entries = { k: { kind: 'expense', id: 'k', t: 10, d: 'A', data: 'a' } }
    const y: Entries = { k: { kind: 'expense', id: 'k', t: 10, d: 'B', data: 'b' } }
    expect(mergeEntries(x, y)['k']!.data).toBe('b')
    expect(mergeEntries(y, x)['k']!.data).toBe('b')
  })
})

describe('동시 덮어쓰기', () => {
  it('파일에서 빠진 변경을 쓴 기기가 다음 맞추기에서 되살린다', () => {
    // A·B 가 같은 파일을 읽고 A 가 먼저 쓴 뒤 B 가 A 의 변경 없이 덮어썼다
    const file0: Entries = {}
    const aLocal = localEntries([rec('a1', { v: 1 })], {}, 10, 'A')
    const afterA = mergeEntries(aLocal, file0)
    const aBase = toBase(afterA)
    const bLocal = localEntries([rec('b1', { v: 2 })], {}, 11, 'B')
    const file1 = mergeEntries(bLocal, file0) // A 의 a1 이 빠졌다
    // A 가 다시 맞춘다: 바뀐 게 없어도 자기 사본의 a1 을 넣는다
    const aAgain = localEntries([rec('a1', { v: 1 })], aBase, 20, 'A')
    const file2 = mergeEntries(aAgain, file1)
    expect(Object.keys(file2).sort()).toEqual(['expense:a1', 'expense:b1'])
    expect(file2['expense:a1']).toMatchObject({ t: 10, d: 'A' })
  })
})

describe('시계', () => {
  it('기기 시계가 늦어도 이미 본 시각보다 나중으로 매긴다', () => {
    const seen = maxClock({ x: { t: 1000 } }, { y: { t: 2000 } })
    expect(seen).toBe(2000)
    expect(nextClock(500, seen)).toBe(2001)
    expect(nextClock(3000, seen)).toBe(3000)
  })
})

describe('sameEntries', () => {
  it('꼬리표가 같으면 같다고 본다', () => {
    const e = localEntries([rec('e1', { v: 1 })], {}, 1, 'A')
    expect(sameEntries(e, structuredClone(e))).toBe(true)
    expect(sameEntries(e, {})).toBe(false)
  })
})
