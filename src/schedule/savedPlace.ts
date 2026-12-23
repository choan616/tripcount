// 찜한 장소(가고 싶은 곳 D-133, 자주 가는 곳 D-138, 두 칩 목록 D-142) 폼 값 ↔ SavedPlace, 장소를 일정 폼으로 옮기기, 일정에서 자주 가는 곳 만들기 — 화면과 떼어 테스트로 고정한다
import type { SavedPlace, ScheduleItem } from '../db/schema.ts'
import { hasCoords } from '../map/route.ts'
import { sortScheduleItems } from './days.ts'
import type { ScheduleForm } from './form.ts'

/** 장소 폼은 일정 폼에서 날짜·시간만 뺀 것이다. 같은 편집 화면을 쓴다 */
export type PlaceForm = Pick<ScheduleForm, 'title' | 'place' | 'memo' | 'coords'>

export function placeToForm(p: SavedPlace): PlaceForm {
  return { title: p.title, place: p.place ?? '', memo: p.memo ?? '', coords: hasCoords(p) ? { lat: p.lat!, lng: p.lng! } : null }
}

/** 일정에 넣을 때 쓰는 일정 폼. 이름·장소·위치·메모를 그대로 옮기고 날짜는 고른 날, 시간은 비운다 */
export function placeToScheduleForm(p: SavedPlace, date: string): ScheduleForm {
  return { ...placeToForm(p), date, startTime: '', endTime: '' }
}

export function validatePlaceForm(form: PlaceForm): Partial<Record<keyof PlaceForm, string>> {
  return form.title.trim() === '' ? { title: '장소 이름을 적어 주세요' } : {}
}

/** 비운 칸은 키째 뺀다. 좌표는 폼에 보이는 값을 그대로 쓴다 (D-56 과 같다). repeat 이면 자주 가는 곳 (D-138) */
export function formToPlace(form: PlaceForm, base: Pick<SavedPlace, 'id' | 'tripId' | 'order' | 'createdAt'>, repeat = false): SavedPlace {
  const p: SavedPlace = { ...base, title: form.title.trim() }
  if (repeat) p.repeat = true
  const place = form.place.trim()
  if (place !== '') p.place = place
  const memo = form.memo.trim()
  if (memo !== '') p.memo = memo
  if (form.coords !== null) {
    p.lat = form.coords.lat
    p.lng = form.coords.lng
  }
  return p
}

/** 모음 순서. 순서가 같으면 먼저 넣은 것 먼저 */
export function sortPlaces(list: readonly SavedPlace[]): SavedPlace[] {
  return [...list].sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
}

/** '일정에 넣은 곳' 한 줄 — 찜한 장소에서 넣은 일정과 그 장소 (D-142) */
export interface ScheduledPlace {
  item: ScheduleItem
  place: SavedPlace
}

/**
 * 찜한 장소 화면의 두 칩 목록 (D-142).
 * want(가고 싶은 곳): 자주 가는 곳(늘 남음) 먼저, 그다음 아직 어느 일정도 가리키지 않는 가고 싶은 곳. 각자 모음 순서.
 * scheduled(일정에 넣은 곳): 찜한 장소를 가리키는 일정을 날짜·그날 순서대로. 가리키는 장소가 지워졌으면 뺀다.
 * 자주 가는 곳은 일정에 넣은 만큼 scheduled 에도 줄이 생긴다
 */
export function placeLists(places: readonly SavedPlace[], items: readonly ScheduleItem[]): { want: SavedPlace[]; scheduled: ScheduledPlace[] } {
  const byId = new Map(places.map((p) => [p.id, p] as const))
  const scheduled: ScheduledPlace[] = []
  for (const item of sortScheduleItems(items)) {
    const place = item.savedPlaceId === undefined ? undefined : byId.get(item.savedPlaceId)
    if (place !== undefined) scheduled.push({ item, place })
  }
  const linked = new Set(scheduled.map((s) => s.place.id))
  const sorted = sortPlaces(places)
  return {
    want: [...sorted.filter((p) => p.repeat === true), ...sorted.filter((p) => p.repeat !== true && !linked.has(p.id))],
    scheduled,
  }
}

/**
 * 일정 편집 중에 찜한 장소를 골라 채운다(D-138). 장소·위치는 그 장소로 바꾸고, 일정 이름·메모는 비어 있을 때만 채운다 —
 * '호텔 체크인'·'호텔 출발'처럼 같은 곳을 여러 일정이 다른 이름으로 쓴다. 날짜·시간은 그대로
 */
export function pickIntoForm(form: ScheduleForm, p: SavedPlace): ScheduleForm {
  const from = placeToForm(p)
  return {
    ...form,
    title: form.title.trim() === '' ? from.title : form.title,
    place: from.place !== '' ? from.place : form.title.trim() === '' ? form.place : from.title,
    memo: form.memo.trim() === '' ? from.memo : form.memo,
    coords: from.coords ?? form.coords,
  }
}

/**
 * 일정 폼으로 자주 가는 곳을 만든다(D-138). 이름은 장소 칸, 비었으면 일정 이름. 메모는 그 일정 것이라 옮기지 않는다.
 * 장소 칸·위치가 모두 비었으면 찜할 게 없어 null
 */
export function formToRepeatPlace(form: ScheduleForm, base: Pick<SavedPlace, 'id' | 'tripId' | 'createdAt'>): SavedPlace | null {
  const place = form.place.trim()
  if (place === '' && form.coords === null) return null
  const title = place !== '' ? place : form.title.trim()
  if (title === '') return null
  return formToPlace({ title, place, memo: '', coords: form.coords }, { ...base, order: 0 }, true)
}

/** 같은 자주 가는 곳이 이미 있는지 — 위치가 있으면 좌표(약 1m)로, 없으면 이름으로 본다 */
export function hasSameRepeat(list: readonly SavedPlace[], candidate: SavedPlace): boolean {
  const key = (p: SavedPlace): string => (hasCoords(p) ? `${p.lat!.toFixed(5)},${p.lng!.toFixed(5)}` : `name:${p.title.trim()}`)
  return list.some((p) => p.repeat === true && key(p) === key(candidate))
}
