// tokens.css 색 대비 고정 — decisions.md D-03 과 토큰 주석의 대비 수치를 실제 값으로 계산해 확인한다
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(import.meta.dirname, '../src/styles/tokens.css'), 'utf8')

/** 선택자 블록 안의 `--이름: #hex` 를 읽는다. 블록이 없거나 값이 hex 가 아니면 테스트가 깨진다 */
function token(name: string, selector = ':root'): string {
  const start = css.indexOf(`${selector} {`)
  const block = css.slice(start, css.indexOf('}', start))
  const hit = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\b`).exec(block)
  if (start < 0 || hit === null) throw new Error(`${selector} 에 --${name} hex 값이 없다`)
  return hit[1]!
}

/** WCAG 2.x 상대 휘도 */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const AA_TEXT = 4.5

describe('tokens.css 대비', () => {
  it('D-03 흰 글자가 얹히는 코럴은 AA 를 넘는다', () => {
    expect(contrast(token('accent-strong'), token('on-accent'))).toBeGreaterThanOrEqual(AA_TEXT)
  })

  it('D-03 장식용 코럴은 흰 글자로 AA 에 못 미친다 — 글자에 쓰면 안 되는 이유', () => {
    expect(contrast(token('accent'), token('on-accent'))).toBeLessThan(AA_TEXT)
  })

  it('코럴 글자는 오사카 테마 배경 위에서 AA 를 넘는다', () => {
    expect(contrast(token('accent-ink'), token('theme-list', '.theme-osaka'))).toBeGreaterThanOrEqual(AA_TEXT)
  })

  it('링크 색은 흰 바탕에서 AA 를 넘는다', () => {
    expect(contrast(token('info'), token('surface'))).toBeGreaterThanOrEqual(AA_TEXT)
  })

  it('링크 칩 글자는 칩 배경에서, 위험 글자는 흰 바탕에서 AA 를 넘는다', () => {
    expect(contrast(token('info-ink'), token('info-soft'))).toBeGreaterThanOrEqual(AA_TEXT)
    expect(contrast(token('danger'), token('surface'))).toBeGreaterThanOrEqual(AA_TEXT)
  })

  it('코럴 글자·보조 글자는 기본 테마 배경 위에서도 AA 를 넘는다 (S1 진행 중 표시)', () => {
    expect(contrast(token('accent-ink'), token('theme-list'))).toBeGreaterThanOrEqual(AA_TEXT)
    expect(contrast(token('ink-sub'), token('theme-list'))).toBeGreaterThanOrEqual(AA_TEXT)
  })

  it('S1 예산 막대(먹색)는 막대 바탕과 3:1 을 넘는다 (D-67, WCAG 1.4.11)', () => {
    expect(contrast(token('ink'), token('rule'))).toBeGreaterThanOrEqual(3)
  })

  it('본문·보조 글자는 흰 바탕에서 AA 를 넘는다', () => {
    expect(contrast(token('ink'), token('surface'))).toBeGreaterThanOrEqual(AA_TEXT)
    expect(contrast(token('ink-sub'), token('surface'))).toBeGreaterThanOrEqual(AA_TEXT)
  })

  it('S3·S6 보조 글자는 펼친 목록·나눔 버튼·미확정 표시 바탕에서 AA 를 넘는다', () => {
    expect(contrast(token('ink-sub'), token('surface-sunk'))).toBeGreaterThanOrEqual(AA_TEXT)
    expect(contrast(token('ink-sub'), token('surface-muted'))).toBeGreaterThanOrEqual(AA_TEXT)
    expect(contrast(token('ink-sub'), token('attention'))).toBeGreaterThanOrEqual(AA_TEXT)
    expect(contrast(token('ink'), token('theme-entry'))).toBeGreaterThanOrEqual(AA_TEXT)
    // 여행 안 머리(D-69 모래색) 위 보조 글자: 기간·동행·지출 건수
    expect(contrast(token('ink-sub'), token('theme-schedule'))).toBeGreaterThanOrEqual(AA_TEXT)
  })

  it('S9 결산 머리(D-71 모래색) 위 글자·보조 글자는 AA 를 넘는다', () => {
    expect(contrast(token('theme-summary-ink'), token('theme-summary'))).toBeGreaterThanOrEqual(AA_TEXT)
    expect(contrast(token('theme-summary-sub'), token('theme-summary'))).toBeGreaterThanOrEqual(AA_TEXT)
  })
})
