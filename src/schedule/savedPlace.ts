// 가고 싶은 곳(D-133) 폼 값 ↔ SavedPlace, 그리고 장소를 일정 폼으로 옮기기 — 화면과 떼어 테스트로 고정한다
import type { SavedPlace } from '../db/schema.ts'
import { hasCoords } from '../map/route.ts'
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

/** 비운 칸은 키째 뺀다. 좌표는 폼에 보이는 값을 그대로 쓴다 (D-56 과 같다) */
export function formToPlace(form: PlaceForm, base: Pick<SavedPlace, 'id' | 'tripId' | 'order' | 'createdAt'>): SavedPlace {
  const p: SavedPlace = { ...base, title: form.title.trim() }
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
