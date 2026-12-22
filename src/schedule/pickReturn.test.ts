// 찜한 장소 고르기 왕복 고정 — 고른 장소는 지울 때까지 남고, 기록 속 적던 내용은 모양이 맞을 때만 읽는다 (D-138)
import { afterEach, describe, expect, it } from 'vitest'
import { clearPendingPick, peekPendingPick, readDraft, setPendingPick } from './pickReturn.ts'

const form = { date: '2027-01-21', startTime: '09:00', endTime: '', title: '호텔 출발', place: '', memo: '', coords: null }

describe('고른 장소 건네기', () => {
  afterEach(clearPendingPick)
  it('여러 번 읽어도 남고 지우면 없다', () => {
    expect(peekPendingPick()).toBeNull()
    setPendingPick('h')
    expect(peekPendingPick()).toBe('h')
    expect(peekPendingPick()).toBe('h')
    clearPendingPick()
    expect(peekPendingPick()).toBeNull()
  })
})

describe('readDraft', () => {
  it('기록에 담긴 적던 내용을 꺼낸다', () => {
    expect(readDraft({ scheduleDraft: { form, repeat: true, pickedId: 'w' } })).toEqual({ form, repeat: true, pickedId: 'w' })
    expect(readDraft({ scheduleDraft: { form, repeat: false } })).toEqual({ form, repeat: false, pickedId: null })
  })
  it('없거나 모양이 다르면 null', () => {
    expect(readDraft(null)).toBeNull()
    expect(readDraft({ entrySheet: {} })).toBeNull()
    expect(readDraft({ scheduleDraft: { form } })).toBeNull()
  })
})
