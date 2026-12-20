// 가고 싶은 곳 저장 동작 고정 — 끝에 붙이기, 고치기, 일정으로 옮기면 모음에서 빠지기, 여행 삭제 연쇄, 폼 변환 (D-133)
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeTripCountDB, DB_NAME, openTripCountDB, type TripCountDatabase } from './index.ts'
import { deletePlace, listPlaces, savePlace } from './places.ts'
import type { SavedPlace, Trip } from './schema.ts'
import { deleteTripCascade, listScheduleItems, saveScheduleItem } from './trips.ts'
import { formToPlace, placeToForm, placeToScheduleForm, validatePlaceForm } from '../schedule/savedPlace.ts'
import { formToItem } from '../schedule/form.ts'

let db: TripCountDatabase

const trip: Trip = {
  id: 't1',
  name: '고베',
  startDate: '2027-01-20',
  endDate: '2027-01-24',
  countries: ['JP'],
  baseCurrency: 'JPY',
  homeCurrency: 'KRW',
  travelers: [{ id: 'me', name: '나' }],
  createdAt: '2026-12-20T21:00',
}

const place = (id: string, title: string, extra: Partial<SavedPlace> = {}): SavedPlace => ({ id, tripId: 't1', title, order: 0, createdAt: '2026-12-20T21:00', ...extra })

beforeEach(async () => {
  db = await openTripCountDB()
  await db.put('trips', trip)
})

afterEach(async () => {
  await closeTripCountDB()
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(new Error('DB 삭제 실패'))
  })
})

describe('가고 싶은 곳 저장', () => {
  it('새 장소는 끝에 붙고, 고친 장소는 자리를 지킨다', async () => {
    await savePlace(db, place('p1', '포트타워'), true)
    await savePlace(db, place('p2', '아카후지'), true)
    await savePlace(db, place('p3', '기타노이진칸'), true)
    await savePlace(db, place('p1', '포트타워 야경', { order: 0 }), false)
    expect((await listPlaces(db, 't1')).map((p) => [p.title, p.order])).toEqual([
      ['포트타워 야경', 0],
      ['아카후지', 1],
      ['기타노이진칸', 2],
    ])
    await deletePlace(db, 'p2')
    expect((await listPlaces(db, 't1')).map((p) => p.id)).toEqual(['p1', 'p3'])
  })

  it('일정에 넣으면 일정이 생기고 같은 장소는 모음에서 빠진다', async () => {
    const saved = await savePlace(db, place('p1', '포트타워', { place: '神戸ポートタワー', lat: 34.6826, lng: 135.1867, memo: '해 질 녘' }), true)
    const form = placeToScheduleForm(saved, '2027-01-21')
    expect(form).toEqual({ date: '2027-01-21', startTime: '', endTime: '', title: '포트타워', place: '神戸ポートタワー', memo: '해 질 녘', coords: { lat: 34.6826, lng: 135.1867 } })
    await saveScheduleItem(db, formToItem({ ...form, startTime: '18:00' }, { id: 's1', tripId: 't1', order: 0 }), null, saved.id)
    expect(await listPlaces(db, 't1')).toEqual([])
    expect(await listScheduleItems(db, 't1')).toMatchObject([{ id: 's1', date: '2027-01-21', startTime: '18:00', title: '포트타워', place: '神戸ポートタワー', lat: 34.6826, lng: 135.1867, memo: '해 질 녘' }])
  })

  it('여행을 지우면 모은 장소도 지워진다', async () => {
    await savePlace(db, place('p1', '포트타워'), true)
    await db.put('savedPlaces', { ...place('x1', '다른 여행'), tripId: 't2' })
    await deleteTripCascade(db, 't1')
    expect(await db.getAll('savedPlaces')).toMatchObject([{ id: 'x1' }])
  })
})

describe('장소 폼', () => {
  it('비운 칸은 빼고 위치는 그대로 옮긴다', () => {
    const p = formToPlace({ title: ' 포트타워 ', place: '', memo: '  ', coords: { lat: 34.6, lng: 135.1 } }, { id: 'p1', tripId: 't1', order: 2, createdAt: 'x' })
    expect(p).toEqual({ id: 'p1', tripId: 't1', order: 2, createdAt: 'x', title: '포트타워', lat: 34.6, lng: 135.1 })
    expect(placeToForm(p)).toEqual({ title: '포트타워', place: '', memo: '', coords: { lat: 34.6, lng: 135.1 } })
  })
  it('이름이 없으면 저장하지 않는다', () => {
    expect(validatePlaceForm({ title: '  ', place: '고베', memo: '', coords: null })).toEqual({ title: '장소 이름을 적어 주세요' })
    expect(validatePlaceForm({ title: '포트타워', place: '', memo: '', coords: null })).toEqual({})
  })
})
