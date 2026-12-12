// checklist.md 가드 — 남은 일만 두는 규칙(끝낸 항목은 지운다)을 테스트로 지킨다
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const checklist = readFileSync(resolve(import.meta.dirname, '../checklist.md'), 'utf8')

describe('checklist.md', () => {
  it('끝낸 항목([x])이 남아 있지 않다 — 끝내면 지우고 이력은 커밋에 둔다', () => {
    const done = checklist.split('\n').filter((line) => /^\s*[-*]\s+\[[xX]\]/.test(line))
    expect(done).toEqual([])
  })
})
