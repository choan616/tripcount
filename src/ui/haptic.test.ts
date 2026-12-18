// 손끝 진동이 기기마다 맞는 길로 가는지 본다 (D-100)
import { afterEach, describe, expect, it, vi } from 'vitest'
import { haptic } from './haptic.ts'

function fakeDocument() {
  const clicks: string[] = []
  const head = { children: [] as unknown[], appendChild: (el: unknown) => head.children.push(el) }
  const make = (tag: string) => {
    const el: Record<string, unknown> = {
      tag,
      attrs: {} as Record<string, string>,
      style: {},
      kids: [] as unknown[],
      setAttribute: (k: string, v: string) => ((el.attrs as Record<string, string>)[k] = v),
      appendChild: (c: unknown) => (el.kids as unknown[]).push(c),
      click: () => clicks.push(tag),
      remove: () => head.children.splice(head.children.indexOf(el), 1),
    }
    return el
  }
  return { doc: { head, createElement: make }, clicks, head }
}

afterEach(() => vi.unstubAllGlobals())

describe('haptic', () => {
  it('진동 API 가 있으면(안드로이드) 그 길이로 떤다', () => {
    const vibrate = vi.fn(() => true)
    vi.stubGlobal('navigator', { vibrate, userAgent: 'Android', maxTouchPoints: 5 })
    haptic(8)
    expect(vibrate).toHaveBeenCalledWith(8)
  })

  it('아이폰은 스위치 칸 label 을 눌렀다가 치운다', () => {
    const { doc, clicks, head } = fakeDocument()
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X)', maxTouchPoints: 5 })
    vi.stubGlobal('document', doc)
    haptic()
    expect(clicks).toEqual(['label'])
    expect(head.children).toHaveLength(0)
  })

  it('진동도 아이폰도 아니면(PC) 아무것도 하지 않는다', () => {
    const { doc, clicks } = fakeDocument()
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0)', maxTouchPoints: 0 })
    vi.stubGlobal('document', doc)
    haptic()
    expect(clicks).toEqual([])
  })
})
