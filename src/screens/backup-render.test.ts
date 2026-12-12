// S10 백업 영역 테스트 — 진행 문구와, 클라이언트 ID 없는 빌드에서 연결 버튼 대신 안내가 나오는지 서버 렌더로 본다
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { hasGoogleClientId } from '../backup/drive.ts'
import BackupSection, { progressLabel } from './BackupSection.tsx'

describe('progressLabel', () => {
  it('사진은 몇 번째인지 1부터 센다', () => {
    expect(progressLabel({ phase: 'photos', done: 0, total: 12 })).toBe('사진 1/12장 옮기는 중…')
    expect(progressLabel({ phase: 'photos', done: 0, total: 0 })).toBe('사진 확인 중…')
    expect(progressLabel({ phase: 'save' })).toBe('기기에 저장하는 중…')
  })
})

describe('BackupSection', () => {
  // 로컬 .env.local 에 ID 를 넣어 두면 이 경우를 만들 수 없어 건너뛴다
  it.skipIf(hasGoogleClientId())('클라이언트 ID 가 없는 빌드는 연결 버튼 대신 쓸 수 없다고 알린다', () => {
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(BackupSection)))
    expect(html).toContain('백업')
    expect(html).toContain('구글 연결 정보가 들어 있지 않아')
    expect(html).not.toContain('Google 드라이브 연결')
  })
})
