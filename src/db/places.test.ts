// 찜한 장소 저장 동작 고정 — 끝에 붙이기, 고치기, 일정으로 옮기면 모음에서 빠지기, 자주 가는 곳은 남기기·일정에서 찜하기, 여행 삭제 연쇄, 폼 변환 (D-133·138)
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { closeTripCountDB, DB_NAME, openTripCountDB, type TripCountDatabase } from './index.ts'
import { deletePlace, listPlaces, savePlace } from './places.ts'
import type { SavedPlace, ScheduleItem, Trip } from './schema.ts'
import { deleteScheduleItem, deleteTripCascade, listScheduleItems, saveScheduleItem, undoUnschedule, unscheduleItem } from './trips.ts'
import { formToPlace, formToRepeatPlace, hasSameRepeat, itemToWishPlace, pickIntoForm, placeAfterDelete, placeLists, placeToForm, placeToScheduleForm, scheduledCoords, scheduledTitle, validatePlaceForm, type ScheduledPlace } from '../schedule/savedPlace.ts'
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

  it('일정에 넣으면 일정이 그 장소를 가리키고, 장소는 가고 싶은 곳에서 일정에 넣은 곳으로 옮겨 보인다 (D-142)', async () => {
    const saved = await savePlace(db, place('p1', '포트타워', { place: '神戸ポートタワー', lat: 34.6826, lng: 135.1867, memo: '해 질 녘' }), true)
    const form = placeToScheduleForm(saved, '2027-01-21')
    expect(form).toEqual({ date: '2027-01-21', startTime: '', endTime: '', transit: '', tips: '', title: '포트타워', place: '神戸ポートタワー', memo: '해 질 녘', coords: { lat: 34.6826, lng: 135.1867 } })
    await saveScheduleItem(db, { ...formToItem({ ...form, startTime: '18:00' }, { id: 's1', tripId: 't1', order: 0 }), savedPlaceId: saved.id }, null)
    const places = await listPlaces(db, 't1')
    expect(places.map((p) => p.id)).toEqual(['p1'])
    const items = await listScheduleItems(db, 't1')
    expect(items).toMatchObject([{ id: 's1', date: '2027-01-21', startTime: '18:00', title: '포트타워', place: '神戸ポートタワー', lat: 34.6826, lng: 135.1867, memo: '해 질 녘', savedPlaceId: 'p1' }])
    const lists = placeLists(places, items)
    expect(lists.want).toEqual([])
    expect(lists.scheduled.map((s) => [s.items[0].id, s.place?.id])).toEqual([['s1', 'p1']])
    // 일정 − 로 일정을 지우면 다시 가고 싶은 곳이다
    expect(await deleteScheduleItem(db, items[0]!, { id: 'wish', createdAt: '2026-12-26T20:00' })).toEqual({ detached: [], wishId: undefined, moved: true })
    expect(placeLists(await listPlaces(db, 't1'), await listScheduleItems(db, 't1')).want.map((p) => p.id)).toEqual(['p1'])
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

describe('자주 가는 곳 (D-138)', () => {
  const form = { date: '2027-01-21', startTime: '09:00', endTime: '', title: '호텔 출발', place: '고베 호텔', transit: '', tips: '', memo: '조식 7시', coords: { lat: 34.69, lng: 135.19 } }

  it('일정을 저장하며 찜하면 같은 트랜잭션으로 찜한 장소 끝에 자주 가는 곳이 붙는다', async () => {
    await savePlace(db, place('w', '포트타워'), true)
    const hotel = formToRepeatPlace(form, { id: 'h', tripId: 't1', createdAt: '2026-12-22T15:00' })!
    expect(hotel).toMatchObject({ title: '고베 호텔', place: '고베 호텔', lat: 34.69, lng: 135.19, repeat: true })
    expect(hotel.memo).toBeUndefined()
    await saveScheduleItem(db, formToItem(form, { id: 's1', tripId: 't1', order: 0 }), null, hotel)
    const list = await listPlaces(db, 't1')
    expect(list.map((p) => [p.id, p.order])).toEqual([
      ['w', 0],
      ['h', 1],
    ])
    expect((await listScheduleItems(db, 't1')).map((i) => i.title)).toEqual(['호텔 출발'])
  })
  it('장소·위치가 없으면 찜할 게 없다', () => {
    expect(formToRepeatPlace({ ...form, place: '', coords: null }, { id: 'h', tripId: 't1', createdAt: '' })).toBeNull()
  })
  it('장소 칸이 비면 일정 이름으로 찜한다', () => {
    expect(formToRepeatPlace({ ...form, place: '' }, { id: 'h', tripId: 't1', createdAt: '' })?.title).toBe('호텔 출발')
  })
  it('같은 좌표(없으면 같은 이름)의 자주 가는 곳이 있으면 같은 곳으로 본다', () => {
    const saved = [place('h', '고베 호텔', { repeat: true, lat: 34.69, lng: 135.19 }), place('n', '라멘집', { repeat: true })]
    expect(hasSameRepeat(saved, place('x', '호텔', { lat: 34.690001, lng: 135.19 }))).toBe(true)
    expect(hasSameRepeat(saved, place('x', '라멘집'))).toBe(true)
    expect(hasSameRepeat(saved, place('x', '포트타워', { lat: 34.68, lng: 135.18 }))).toBe(false)
    expect(hasSameRepeat([place('w', '라멘집')], place('x', '라멘집'))).toBe(false)
  })
  it('가고 싶은 곳 칩은 자주 가는 곳 먼저, 일정에 넣은 곳 칩은 날짜·순서대로 (D-142)', () => {
    const places = [place('a', 'A', { order: 1 }), place('h', '호텔', { repeat: true, order: 2 }), place('b', 'B', { order: 0 }), place('c', 'C', { order: 3 })]
    const item = (id: string, date: string, order: number, savedPlaceId?: string) => ({ id, tripId: 't1', date, title: id, order, ...(savedPlaceId !== undefined && { savedPlaceId }) })
    const { want, scheduled } = placeLists(places, [
      item('x2', '2027-01-22', 0, 'h'),
      item('x1', '2027-01-21', 1, 'c'),
      item('x0', '2027-01-21', 0, 'h'),
      item('plain', '2027-01-21', 2),
      item('gone', '2027-01-21', 3, 'deleted-place'),
    ])
    // 자주 가는 곳은 일정에 넣어도 남고, 넣은 가고 싶은 곳(C)은 빠진다
    expect(want.map((p) => p.id)).toEqual(['h', 'b', 'a'])
    // 찜한 장소를 가리키는 일정만(장소 칸·위치 없는 일정은 빼고), 지워진 장소를 가리키면 뺀다
    // 같은 찜한 장소(호텔)를 가리키는 두 일정은 한 줄로 묶인다 (D-147)
    expect(scheduled.map((s) => [s.items.map((i) => i.id), s.place?.id])).toEqual([
      [['x0', 'x2'], 'h'],
      [['x1'], 'c'],
    ])
  })
  it('일정에 넣은 곳 칩에는 장소 칸이나 위치가 있는 기존 일정도 나온다', () => {
    const item = (id: string, extra: object) => ({ id, tripId: 't1', date: '2027-01-21', title: id, order: 0, ...extra })
    const { scheduled } = placeLists([], [item('named', { place: '모토마치' }), item('pinned', { lat: 34.6, lng: 135.1, order: 1 }), item('bare', { order: 2 }), item('gone', { place: '하버랜드', savedPlaceId: 'x', order: 3 })])
    expect(scheduled.map((s) => [s.items[0].id, s.place, scheduledTitle(s)])).toEqual([
      ['named', null, '모토마치'],
      ['pinned', null, 'pinned'],
      ['gone', null, '하버랜드'],
    ])
  })
  it('같은 곳을 다른 이름·시간으로 넣은 일정은 한 줄로 묶이고, 이름은 장소 칸을 쓴다 (D-147)', () => {
    const item = (id: string, date: string, order: number, extra: object) => ({ id, tripId: 't1', date, title: id, order, ...extra })
    const { scheduled } = placeLists([], [
      // 같은 좌표, 다른 이름
      item('lunch', '2027-01-21', 0, { title: '점심', place: '모토마치 라멘', lat: 34.69, lng: 135.18 }),
      item('again', '2027-01-23', 0, { title: '라멘 다시', lat: 34.69, lng: 135.18 }),
      // 지도를 눌러 고른 같은 건물 — 약 11m 어긋남
      item('near', '2027-01-22', 0, { title: '야식', lat: 34.6901, lng: 135.18 }),
      // 위치 없이 장소 칸만 같은 일정(띄어쓰기·대소문자 무시)
      item('text', '2027-01-24', 0, { title: '마지막', place: ' 모토마치  라멘 ' }),
      // 약 110m 떨어진 다른 곳
      item('far', '2027-01-21', 1, { title: '카페', lat: 34.691, lng: 135.18 }),
    ])
    expect(scheduled.map((s) => [s.items.map((i) => i.id), scheduledTitle(s)])).toEqual([
      [['lunch', 'near', 'again', 'text'], '모토마치 라멘'],
      [['far'], '카페'],
    ])
    expect(scheduledCoords(scheduled[0]!)).toEqual({ lat: 34.69, lng: 135.18 })
  })
  it('둘 다 위치가 있고 멀면 장소 칸이 같아도 다른 곳이다', () => {
    const item = (id: string, order: number, lat: number) => ({ id, tripId: 't1', date: '2027-01-21', title: id, order, place: '세븐일레븐', lat, lng: 135.18 })
    expect(placeLists([], [item('a', 0, 34.69), item('b', 1, 34.7)]).scheduled.map((s) => s.items.length)).toEqual([1, 1])
  })
  it('찜한 장소와 이어진 일정이 묶음에 있으면 그 장소 이름·위치를 쓴다', () => {
    const hotel = place('h', '고베 호텔', { repeat: true, lat: 34.69, lng: 135.19 })
    const { scheduled } = placeLists([hotel], [
      { id: 'out', tripId: 't1', date: '2027-01-21', title: '호텔 출발', order: 0, place: '호텔', lat: 34.69, lng: 135.19 },
      { id: 'in', tripId: 't1', date: '2027-01-20', title: '체크인', order: 0, savedPlaceId: 'h' },
    ])
    expect(scheduled).toHaveLength(1)
    const [only] = scheduled as [ScheduledPlace]
    expect(only.items.map((i) => i.id)).toEqual(['in', 'out'])
    expect(only.place?.id).toBe('h')
    expect(scheduledTitle(only)).toBe('고베 호텔')
    expect(scheduledCoords(only)).toEqual({ lat: 34.69, lng: 135.19 })
  })
  it('장소 폼에서 자주 가는 곳을 고르면 repeat 이 붙는다', () => {
    expect(formToPlace({ title: '호텔', place: '', memo: '', coords: null }, { id: 'h', tripId: 't1', order: 0, createdAt: '' }, true).repeat).toBe(true)
    expect(formToPlace({ title: '호텔', place: '', memo: '', coords: null }, { id: 'h', tripId: 't1', order: 0, createdAt: '' }).repeat).toBeUndefined()
  })
  it('고르면 장소·위치는 바꾸고, 일정 이름·메모는 비었을 때만 채운다', () => {
    const hotel = place('h', '고베 호텔', { repeat: true, place: '고베 호텔', lat: 34.69, lng: 135.19, memo: '체크인 3시' })
    const filled = pickIntoForm({ ...form, place: '', memo: '', coords: null }, hotel)
    expect(filled).toMatchObject({ title: '호텔 출발', place: '고베 호텔', memo: '체크인 3시', coords: { lat: 34.69, lng: 135.19 }, startTime: '09:00' })
    const blank = pickIntoForm({ ...form, title: '', place: '', memo: '', coords: null }, hotel)
    expect(blank.title).toBe('고베 호텔')
    // 장소 칸이 없는 장소는 이름을 장소 칸에 넣는다(일정 이름은 따로 적었으니)
    expect(pickIntoForm({ ...form, place: '' }, place('w', '포트타워')).place).toBe('포트타워')
  })
  it('자주 가는 곳은 일정에 넣어도 남는다(모음에서 빼지 않는 쪽은 화면이 정한다)', async () => {
    await savePlace(db, place('h', '고베 호텔', { repeat: true }), true)
    await saveScheduleItem(db, formToItem(form, { id: 's1', tripId: 't1', order: 0 }), null)
    expect((await listPlaces(db, 't1')).map((p) => p.id)).toEqual(['h'])
  })
  it('이어지지 않은 일정을 일정 − 로 빼면 가고 싶은 곳에 들어가고, 되돌리면 일정·지출이 살아나고 장소는 빠진다 (D-142)', async () => {
    await savePlace(db, place('w', '포트타워'), true)
    const item = { id: 's1', tripId: 't1', date: '2027-01-21', startTime: '12:00', title: '점심', place: '모토마치 라멘', lat: 34.69, lng: 135.18, memo: '줄 김', order: 0 }
    await db.put('scheduleItems', item)
    await db.put('expenses', { id: 'e1', tripId: 't1', scheduleItemId: 's1' } as never)
    const wish = itemToWishPlace(item, { id: 'n', tripId: 't1', createdAt: '2026-12-23T09:40' })
    expect(wish).toEqual({ id: 'n', tripId: 't1', createdAt: '2026-12-23T09:40', order: 0, title: '점심', place: '모토마치 라멘', memo: '줄 김', lat: 34.69, lng: 135.18 })
    // 알아 둘 것은 메모 뒤에 붙고, 교통편은 그날 동선 것이라 옮기지 않는다 (D-153)
    expect(itemToWishPlace({ ...item, tips: '현금만', transit: '지하철' }, { id: 'n', tripId: 't1', createdAt: '' }).memo).toBe('줄 김\n현금만')
    const detached = await unscheduleItem(db, item, wish)
    expect(detached).toEqual(['e1'])
    expect(await listScheduleItems(db, 't1')).toEqual([])
    expect((await listPlaces(db, 't1')).map((p) => [p.id, p.order])).toEqual([
      ['w', 0],
      ['n', 1],
    ])
    await undoUnschedule(db, item, detached, 'n')
    expect((await listScheduleItems(db, 't1')).map((i) => i.id)).toEqual(['s1'])
    expect((await db.get('expenses', 'e1'))?.scheduleItemId).toBe('s1')
    expect((await listPlaces(db, 't1')).map((p) => p.id)).toEqual(['w'])
  })
})

describe('일정을 지우면 장소는 가고 싶은 곳으로 (D-152)', () => {
  const base = { id: 'wish', createdAt: '2026-12-26T20:00' }
  const at = { lat: 34.69, lng: 135.18 }
  const item = (id: string, extra: Partial<ScheduleItem> = {}): ScheduleItem => ({ id, tripId: 't1', date: '2027-01-21', title: '점심', order: 0, ...extra })

  it('직접 적은 일정을 지우면 장소가 가고 싶은 곳 끝에 들어가고, 되돌리면 일정·지출이 살아나고 장소는 빠진다', async () => {
    await savePlace(db, place('w', '포트타워'), true)
    const lunch = item('s1', { place: '모토마치 라멘', memo: '줄 김', ...at })
    await db.put('scheduleItems', lunch)
    await db.put('expenses', { id: 'e1', tripId: 't1', scheduleItemId: 's1' } as never)
    const done = await deleteScheduleItem(db, lunch, base)
    expect(done).toEqual({ detached: ['e1'], wishId: 'wish', moved: true })
    expect(await listScheduleItems(db, 't1')).toEqual([])
    expect((await listPlaces(db, 't1'))[1]).toEqual({ ...base, tripId: 't1', title: '점심', place: '모토마치 라멘', memo: '줄 김', ...at, order: 1 })
    await undoUnschedule(db, lunch, done.detached, done.wishId)
    expect(await listScheduleItems(db, 't1')).toEqual([lunch])
    expect((await db.get('expenses', 'e1'))?.scheduleItemId).toBe('s1')
    expect((await listPlaces(db, 't1')).map((p) => p.id)).toEqual(['w'])
  })

  it('같은 곳을 두 번 넣었으면 마지막 일정을 지울 때 한 번만 옮긴다', async () => {
    const [a, b] = [item('a', { place: '고베 호텔', ...at }), item('b', { title: '체크아웃', date: '2027-01-24', place: '호텔', ...at })]
    await db.put('scheduleItems', a)
    await db.put('scheduleItems', b)
    expect((await deleteScheduleItem(db, a, base)).moved).toBe(false)
    expect(await listPlaces(db, 't1')).toEqual([])
    expect((await deleteScheduleItem(db, b, base)).moved).toBe(true)
    expect(await listPlaces(db, 't1')).toHaveLength(1)
  })

  it('장소 없는 일정, 이미 찜해 둔 곳, 자주 가는 곳은 새로 더하지 않는다', () => {
    expect(placeAfterDelete(item('s'), [item('s')], [])).toBe('none')
    // 위치가 30m 안이거나, 위치가 없으면 장소 칸이 찜한 장소의 장소 칸·이름과 같을 때
    expect(placeAfterDelete(item('s', { place: '타워', ...at }), [], [place('w', '포트타워', at)])).toBe('none')
    expect(placeAfterDelete(item('s', { place: '포트타워' }), [], [place('w', '포트타워')])).toBe('none')
    expect(placeAfterDelete(item('s', { place: '포트타워', ...at }), [], [place('w', '포트타워', { lat: 34.7, lng: 135.18 })])).toBe('new')
    expect(placeAfterDelete(item('s', { savedPlaceId: 'h', ...at }), [], [place('h', '호텔', { repeat: true })])).toBe('none')
  })

  it('찜한 장소에서 넣은 일정은 그 장소의 마지막 일정일 때 돌아오고, 그 장소가 지워졌으면 일정으로 새로 만든다', () => {
    const [a, b] = [item('a', { savedPlaceId: 'w', place: '타워' }), item('b', { savedPlaceId: 'w' })]
    expect(placeAfterDelete(a, [a, b], [place('w', '포트타워')])).toBe('none')
    expect(placeAfterDelete(a, [a], [place('w', '포트타워')])).toBe('back')
    expect(placeAfterDelete(a, [a], [])).toBe('new')
  })
})
