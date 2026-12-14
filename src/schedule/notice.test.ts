// 일행 알림 글 만들기 테스트
import { describe, expect, it } from 'vitest'
import { koreanDay, scheduleNotice } from './notice.ts'

describe('scheduleNotice', () => {
  it('하루 일정을 순서대로 번호·시간·장소와 함께 적는다', () => {
    const text = scheduleNotice({
      tripName: '고베 ',
      dayLabel: koreanDay('2027-01-21'),
      showDate: false,
      items: [
        { date: '2027-01-21', startTime: '10:00', endTime: '12:00', title: '기타노 이진칸', place: '北野異人館' },
        { date: '2027-01-21', startTime: '13:00', title: '점심' },
        { date: '2027-01-21', title: '하버랜드', place: '하버랜드' },
        { date: '2027-01-21', endTime: '22:00', title: '호텔 체크인' },
      ],
    })
    expect(text).toBe(
      '[고베] 1월 21일(목) 일정이 바뀌었어요.\n\n' +
        '1. 10:00–12:00 기타노 이진칸 · 北野異人館\n' +
        '2. 13:00 점심\n' +
        '3. 하버랜드\n' +
        '4. ~22:00 호텔 체크인',
    )
  })

  it('여러 날 묶음이면 줄마다 날짜를 붙인다', () => {
    const text = scheduleNotice({
      tripName: '고베',
      dayLabel: '준비 기간',
      showDate: true,
      items: [{ date: '2027-01-10', title: '환전' }],
    })
    expect(text).toBe('[고베] 준비 기간 일정이 바뀌었어요.\n\n1. 1월 10일(일) 환전')
  })

  it('일정이 없으면 모두 뺐다고 적는다', () => {
    expect(scheduleNotice({ tripName: '고베', dayLabel: '1월 22일(금)', showDate: false, items: [] })).toBe(
      '[고베] 1월 22일(금) 일정이 바뀌었어요.\n\n이날 일정은 모두 뺐어요.',
    )
  })
})
