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
  return { ...placeToForm(p), date, startTime: '', endTime: '', transit: '', tips: '' }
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

/** '일정에 넣은 곳' 한 줄 — 같은 곳을 가리키는 일정 묶음과, 찜한 장소에서 넣었으면 그 장소 (D-142, 장소로 묶기 D-147) */
export interface ScheduledPlace {
  /** 이 곳의 일정들. 날짜·그날 순서대로, 하나 이상 */
  items: [ScheduleItem, ...ScheduleItem[]]
  /** 묶음 중 찜한 장소에서 넣은 일정이 가리키는 장소(첫 번째). 모두 찜한 장소와 이어지지 않은 일정이면 null */
  place: SavedPlace | null
}

/** 줄 이름 — 찜한 장소 이름, 없으면 첫 일정부터 처음 나오는 장소 칸, 그것도 없으면 첫 일정 이름 */
export function scheduledTitle(s: ScheduledPlace): string {
  return s.place?.title ?? s.items.find((i) => (i.place ?? '') !== '')?.place ?? s.items[0].title
}

/** 작은 지도·큰 지도에 쓸 위치 — 위치가 있는 첫 일정, 없으면 찜한 장소의 위치 */
export function scheduledCoords(s: ScheduledPlace): { lat: number; lng: number } | null {
  const at = s.items.find((i) => hasCoords(i)) ?? (s.place !== null && hasCoords(s.place) ? s.place : undefined)
  return at === undefined ? null : { lat: at.lat!, lng: at.lng! }
}

/** 이 거리(m) 안이면 같은 곳으로 본다 — 지도를 눌러 고른 같은 건물은 몇십 m 어긋난다 (D-147) */
export const SAME_PLACE_METERS = 30

function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

/** 같은 곳인지 볼 때 쓰는 일정의 곳 — 이어진 찜한 장소, 위치(없으면 그 장소 위치), 장소 칸(없으면 그 장소의 장소 칸·이름) */
interface Spot {
  placeId: string | undefined
  at: { lat: number; lng: number } | undefined
  text: string
}

function spotOf(item: Pick<ScheduleItem, 'place' | 'lat' | 'lng'>, linked: SavedPlace | undefined): Spot {
  const at = hasCoords(item) ? item : linked !== undefined && hasCoords(linked) ? linked : undefined
  const raw = (item.place ?? '') !== '' ? item.place! : (linked?.place ?? linked?.title ?? '')
  return { placeId: linked?.id, at: at === undefined ? undefined : { lat: at.lat!, lng: at.lng! }, text: raw.trim().replace(/\s+/g, ' ').toLowerCase() }
}

/**
 * 두 일정이 같은 곳인지 (D-147). 일정 이름은 보지 않는다('호텔 체크인'·'호텔 출발').
 * 같은 찜한 장소를 가리키거나, 둘 다 위치가 있고 SAME_PLACE_METERS 안이거나, 한쪽이라도 위치가 없을 때 장소 칸이 같으면 같은 곳.
 * 둘 다 위치가 있는데 멀면 장소 칸이 같아도('세븐일레븐') 다른 곳
 */
function samePlace(a: Spot, b: Spot): boolean {
  if (a.placeId !== undefined && a.placeId === b.placeId) return true
  if (a.at !== undefined && b.at !== undefined) return metersBetween(a.at, b.at) <= SAME_PLACE_METERS
  return a.text !== '' && a.text === b.text
}

/**
 * 찜한 장소 화면의 두 칩 목록 (D-142).
 * want(가고 싶은 곳): 자주 가는 곳(늘 남음) 먼저, 그다음 아직 어느 일정도 가리키지 않는 가고 싶은 곳. 각자 모음 순서.
 * scheduled(일정에 넣은 곳): 이 여행 일정 중 찜한 장소를 가리키거나 장소 칸·위치가 있는 것을(choan 2026-12-23 '기존의 일정에 추가한 것들이 나오도록')
 * 같은 곳끼리 한 줄로 묶어(D-147, choan 2026-12-23 '같은 장소를 다른 이름으로 다른 시간으로 입력했더니 중복으로 나온다') 첫 일정의 날짜·그날 순서대로.
 * 지워진 장소를 가리키는 일정은 장소 칸·위치가 있을 때만 이어지지 않은 일정으로 보인다
 */
export function placeLists(places: readonly SavedPlace[], items: readonly ScheduleItem[]): { want: SavedPlace[]; scheduled: ScheduledPlace[] } {
  const byId = new Map(places.map((p) => [p.id, p] as const))
  const liveIds = new Set(byId.keys())
  const shown = sortScheduleItems(items).filter((item) => (item.savedPlaceId !== undefined && liveIds.has(item.savedPlaceId)) || (item.place ?? '') !== '' || hasCoords(item))
  const spots = shown.map((item) => spotOf(item, item.savedPlaceId === undefined ? undefined : byId.get(item.savedPlaceId)))
  // 같은 곳끼리 잇는다(이음이 이어지면 한 묶음). 묶음 대표는 가장 앞 일정이라 묶음 순서가 첫 일정 순서가 된다
  const root = shown.map((_, i) => i)
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)))
  for (let i = 0; i < shown.length; i++) {
    for (let j = i + 1; j < shown.length; j++) {
      if (samePlace(spots[i]!, spots[j]!)) {
        const [a, b] = [find(i), find(j)]
        if (a !== b) root[Math.max(a, b)] = Math.min(a, b)
      }
    }
  }
  const groups = new Map<number, [ScheduleItem, ...ScheduleItem[]]>()
  shown.forEach((item, i) => {
    const r = find(i)
    groups.set(r, [...(groups.get(r) ?? []), item] as [ScheduleItem, ...ScheduleItem[]])
  })
  const scheduled: ScheduledPlace[] = [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, group]) => {
      const linkedId = group.find((i) => i.savedPlaceId !== undefined && liveIds.has(i.savedPlaceId))?.savedPlaceId
      return { items: group, place: linkedId === undefined ? null : byId.get(linkedId)! }
    })
  const linked = new Set(shown.flatMap((i) => (i.savedPlaceId !== undefined && liveIds.has(i.savedPlaceId) ? [i.savedPlaceId] : [])))
  const sorted = sortPlaces(places)
  return {
    want: [...sorted.filter((p) => p.repeat === true), ...sorted.filter((p) => p.repeat !== true && !linked.has(p.id))],
    scheduled,
  }
}

/**
 * 일정 탭·일정 편집에서 일정을 지울 때 그 장소가 가고 싶은 곳으로 가는지 (D-152, choan 2026-12-26 '등록했던 일정을 삭제하면 찜한 장소 목록으로 이동').
 * back: 찜한 장소에서 넣은 일정이라 지우면 그 장소가 저절로 돌아온다. new: 가고 싶은 곳에 새로 더한다(itemToWishPlace).
 * none: 옮길 게 없다 — 장소 칸·위치가 없거나, 같은 곳의 다른 일정이 남아 '일정에 넣은 곳'에 그대로 있거나, 이미 찜해 둔 곳이거나, 자주 가는 곳
 */
export function placeAfterDelete(item: ScheduleItem, items: readonly ScheduleItem[], places: readonly SavedPlace[]): 'back' | 'new' | 'none' {
  const byId = new Map(places.map((p) => [p.id, p] as const))
  const linkOf = (i: ScheduleItem): SavedPlace | undefined => (i.savedPlaceId === undefined ? undefined : byId.get(i.savedPlaceId))
  const others = items.filter((i) => i.id !== item.id)
  const linked = linkOf(item)
  if (linked !== undefined) return linked.repeat !== true && !others.some((i) => i.savedPlaceId === linked.id) ? 'back' : 'none'
  if ((item.place ?? '') === '' && !hasCoords(item)) return 'none'
  const spot = spotOf(item, undefined)
  const kept = others.some((i) => samePlace(spot, spotOf(i, linkOf(i)))) || places.some((p) => samePlace(spot, spotOf({}, p)))
  return kept ? 'none' : 'new'
}

/**
 * 찜한 장소와 이어지지 않은 일정을 '일정 −'로 빼거나(D-142) 일정 탭·편집에서 지울 때(D-152) 가고 싶은 곳으로 옮길 장소. 일정 이름·장소 칸·위치·메모를 그대로 옮긴다. 알아 둘 것은 메모 뒤에 붙이고, 교통편은 그날 동선 것이라 옮기지 않는다(D-153) —
 * 다시 '일정 +' 하면 placeToScheduleForm 이 같은 칸을 채운다
 */
export function itemToWishPlace(item: ScheduleItem, base: Pick<SavedPlace, 'id' | 'tripId' | 'createdAt'>): SavedPlace {
  const p: SavedPlace = { ...base, title: item.title, order: 0 }
  if (item.place !== undefined) p.place = item.place
  const memo = [item.memo, item.tips].filter((v) => v !== undefined).join('\n')
  if (memo !== '') p.memo = memo
  if (hasCoords(item)) {
    p.lat = item.lat
    p.lng = item.lng
  }
  return p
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
