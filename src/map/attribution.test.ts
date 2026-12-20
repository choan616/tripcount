// 지도 출처 접기 고정 — 펼친 compact 출처만 (i) 단추로 접고, 넓은 지도의 보통 출처는 건드리지 않는다 (D-125)
import { describe, expect, it } from 'vitest'
import { collapseAttribution } from './MapView.tsx'

function fakeRoot(classes: string[] | null, open = true): { root: ParentNode; el: { classes: Set<string>; open: boolean } } {
  const el = { classes: new Set(classes ?? []), open }
  const node = {
    classList: {
      contains: (c: string) => el.classes.has(c),
      remove: (c: string) => el.classes.delete(c),
    },
    removeAttribute: (name: string) => {
      if (name === 'open') el.open = false
    },
  }
  const root = {
    querySelector: (sel: string) => {
      if (classes === null) return null
      const want = sel.split('.').filter(Boolean)
      return want.every((c) => el.classes.has(c)) ? node : null
    },
  } as unknown as ParentNode
  return { root, el }
}

describe('collapseAttribution', () => {
  it('펼친 compact 출처를 접는다', () => {
    const { root, el } = fakeRoot(['maplibregl-ctrl-attrib', 'maplibregl-compact', 'maplibregl-compact-show'])
    expect(collapseAttribution(root)).toBe(true)
    expect(el.classes.has('maplibregl-compact-show')).toBe(false)
    expect(el.open).toBe(false)
  })
  it('이미 접혔거나 compact 가 아니거나 출처가 없으면 그대로', () => {
    expect(collapseAttribution(fakeRoot(['maplibregl-ctrl-attrib', 'maplibregl-compact'], false).root)).toBe(false)
    const wide = fakeRoot(['maplibregl-ctrl-attrib'])
    expect(collapseAttribution(wide.root)).toBe(false)
    expect(wide.el.open).toBe(true)
    expect(collapseAttribution(fakeRoot(null).root)).toBe(false)
  })
})
