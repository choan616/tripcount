// 일정 저장 + 다른 날 복사(D-79)를 fake-indexeddb 위 실제 트랜잭션으로 확인한다
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeTripCountDB, DB_NAME, openTripCountDB, type TripCountDatabase } from './index.ts'
import type { ScheduleItem } from './schema.ts'
import { listScheduleItems, saveScheduleItemWithCopies } from './trips.ts'

function item(id: string, date: string, order: number, startTime?: string): ScheduleItem {
  return { id, tripId: 't', date, title: id, order, ...(startTime !== undefined && { startTime }) }
}

function rawDelete(): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(new Error('DB 삭제 실패'))
  })
}

let db: TripCountDatabase
beforeEach(async () => {
  db = await openTripCountDB()
})
afterEach(async () => {
  await closeTripCountDB()
  await rawDelete()
})

describe('다른 날에도 넣기', () => {
  it('원래 일정을 저장하고 고른 날마다 복사본을 시간 순서 자리에 넣는다', async () => {
    await db.put('scheduleItems', item('lunch', '2027-01-21', 0, '12:00'))
    await db.put('scheduleItems', item('dinner', '2027-01-21', 1, '19:00'))
    await db.put('scheduleItems', item('free', '2027-01-22', 0))
    const hotel: ScheduleItem = { ...item('hotel', '2027-01-20', 0, '15:00'), place: '고베 호텔', lat: 34.69, lng: 135.19 }
    let n = 0
    const placed = await saveScheduleItemWithCopies(db, hotel, null, ['2027-01-22', '2027-01-21', '2027-01-20', '2027-01-21'], () => `c${++n}`)
    expect(placed).toEqual(['2027-01-21', '2027-01-22'])

    const all = await listScheduleItems(db, 't')
    const byDay = (date: string): string[] => all.filter((i) => i.date === date).map((i) => i.id)
    expect(byDay('2027-01-20')).toEqual(['hotel'])
    // 15:00 은 12:00 뒤, 19:00 앞
    expect(byDay('2027-01-21')).toEqual(['lunch', 'c1', 'dinner'])
    // 시간 없는 일정만 있는 날: 마지막 시간 있는 일정(없음) 뒤 = 맨 앞
    expect(byDay('2027-01-22')).toEqual(['c2', 'free'])
    const c1 = all.find((i) => i.id === 'c1')!
    expect(c1).toMatchObject({ title: 'hotel', place: '고베 호텔', lat: 34.69, lng: 135.19, startTime: '15:00', date: '2027-01-21' })
  })

  it('고른 날이 없으면 보통 저장과 같다', async () => {
    const placed = await saveScheduleItemWithCopies(db, item('a', '2027-01-20', 0), null, [])
    expect(placed).toEqual([])
    expect((await listScheduleItems(db, 't')).map((i) => i.id)).toEqual(['a'])
  })
})
