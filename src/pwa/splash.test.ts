// 시작 화면 고정 — 최소 보이는 시간 셈, index.html 의 시작 화면 그림 링크·파일 크기, 안에 넣은 아이콘이 icon.svg 와 같은지 (D-70)
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SPLASH_MIN_MS, splashWait } from './splash.ts'

const ROOT = resolve(import.meta.dirname, '../..')
const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8')

describe('splashWait', () => {
  it('최소 시간에서 흐른 시간을 뺀 만큼 더 기다리고, 이미 지났으면 0', () => {
    expect(splashWait(0)).toBe(SPLASH_MIN_MS)
    expect(splashWait(400, 1000)).toBe(600)
    expect(splashWait(1000, 1000)).toBe(0)
    expect(splashWait(2500, 1000)).toBe(0)
  })
})

/** PNG 머리(IHDR)에서 가로·세로 픽셀 */
function pngSize(file: string): { width: number; height: number } {
  const buf = readFileSync(file)
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

describe('index.html 아이폰 시작 화면', () => {
  const links = [...html.matchAll(/<link rel="apple-touch-startup-image" media="([^"]+)" href="([^"]+)"/g)].map(
    ([, media = '', href = '']) => ({ media, href }),
  )

  it('시작 화면 그림은 apple-mobile-web-app-capable 이 있어야 쓰인다', () => {
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />')
  })

  it('요즘 아이폰 크기가 빠지지 않았다', () => {
    const sizes = links.map(({ media }) => /device-width: (\d+)px\) and \(device-height: (\d+)px/.exec(media)?.slice(1).join('x'))
    for (const s of ['375x667', '375x812', '390x844', '393x852', '402x874', '414x896', '420x912', '428x926', '430x932', '440x956']) {
      expect(sizes).toContain(s)
    }
  })

  it.each(links.map(({ media, href }) => [href, media] as const))('%s 는 있고 크기가 media 와 맞다', (href, media) => {
    const m = /device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)\) and \(orientation: portrait\)/.exec(media)
    expect(m).not.toBeNull()
    const [w = 0, h = 0, r = 0] = (m ?? []).slice(1).map(Number)
    const file = resolve(ROOT, 'public', href.replace(/^\.\//, ''))
    expect(existsSync(file)).toBe(true)
    expect(pngSize(file)).toEqual({ width: w * r, height: h * r })
  })

  it('#splash 의 지도·핀 두 그림을 합치면 public/icons/icon.svg 그림과 같다', () => {
    const icon = readFileSync(resolve(ROOT, 'public/icons/icon.svg'), 'utf8')
    const flat = (s: string | undefined) => s?.replace(/\s+/g, ' ').trim()
    const iconBody = flat(/<g clip-path="url\(#[\w-]+\)">([\s\S]*?)<\/g>/.exec(icon)?.[1])
    const inner = (id: string) => flat(new RegExp(`<svg id="${id}"[^>]*>\\s*<g>([\\s\\S]*?)<\\/g>`).exec(html)?.[1])
    const map = inner('splash-map')
    const pin = inner('splash-pin')
    expect(map).toBeTruthy()
    expect(pin).toBeTruthy()
    expect(`${map ?? ''} ${pin ?? ''}`).toBe(iconBody)
  })
})
