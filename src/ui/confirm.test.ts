// 확인 창 상태 테스트 — 고른 답이 Promise 로 돌아오고, 새 창은 앞 창을 취소로 닫는다. 창 모양은 서버 렌더로 본다
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { answerConfirm, askConfirm, currentConfirm } from './confirm.ts'
import { ConfirmDialog } from './ConfirmHost.tsx'

describe('확인 창', () => {
  it('지우기를 누르면 true, 취소는 false', async () => {
    const yes = askConfirm({ title: '이 지출을 지울까요?', confirmLabel: '지우기' })
    answerConfirm(currentConfirm()!.id, true)
    await expect(yes).resolves.toBe(true)
    expect(currentConfirm()).toBeNull()

    const no = askConfirm({ title: '이 지출을 지울까요?', confirmLabel: '지우기' })
    answerConfirm(currentConfirm()!.id, false)
    await expect(no).resolves.toBe(false)
  })

  it('새 창이 뜨면 앞 창은 취소로 닫히고, 지난 창 id 의 답은 무시한다', async () => {
    const first = askConfirm({ title: '첫째', confirmLabel: '지우기' })
    const firstId = currentConfirm()!.id
    const second = askConfirm({ title: '둘째', confirmLabel: '지우기' })
    await expect(first).resolves.toBe(false)
    answerConfirm(firstId, true)
    expect(currentConfirm()?.title).toBe('둘째')
    answerConfirm(currentConfirm()!.id, true)
    await expect(second).resolves.toBe(true)
  })

  it('제목·설명·빨간 지우기 버튼을 그린다', () => {
    const html = renderToStaticMarkup(
      createElement(ConfirmDialog, { request: { id: 7, title: "'오사카' 여행을 지울까요?", message: '되돌릴 수 없어요.', confirmLabel: '지우기' } }),
    )
    expect(html).toContain('&#x27;오사카&#x27; 여행을 지울까요?')
    expect(html).toContain('되돌릴 수 없어요.')
    expect(html).toContain('confirm-danger')
    expect(html).toContain('>취소<')
    expect(html).toContain('>지우기<')
  })

  it('primary 는 코럴 버튼', () => {
    const html = renderToStaticMarkup(createElement(ConfirmDialog, { request: { id: 8, title: '바꿀까요?', confirmLabel: '바꾸기', tone: 'primary' } }))
    expect(html).toContain('confirm-primary')
    expect(html).not.toContain('confirm-danger')
  })
})
