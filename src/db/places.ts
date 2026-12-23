// 찜한 장소(D-133·138) 읽기·쓰기. 일정에 넣으면 일정이 savedPlaceId 로 장소를 가리킨다(D-142, saveScheduleItem)
import type { TripCountDatabase } from './index.ts'
import type { SavedPlace } from './schema.ts'
import { sortPlaces } from '../schedule/savedPlace.ts'

export async function listPlaces(db: TripCountDatabase, tripId: string): Promise<SavedPlace[]> {
  return sortPlaces(await db.getAllFromIndex('savedPlaces', 'by-trip', tripId))
}

/** 새 장소는 끝에 붙인다(order 는 여기서 정한다). 있는 장소는 순서를 그대로 두고 덮는다 */
export async function savePlace(db: TripCountDatabase, place: SavedPlace, isNew: boolean): Promise<SavedPlace> {
  const tx = db.transaction('savedPlaces', 'readwrite')
  let saved = place
  if (isNew) {
    const all = await tx.store.index('by-trip').getAll(place.tripId)
    saved = { ...place, order: all.reduce((max, p) => Math.max(max, p.order), -1) + 1 }
  }
  await tx.store.put(saved)
  await tx.done
  return saved
}

export async function deletePlace(db: TripCountDatabase, id: string): Promise<void> {
  await db.delete('savedPlaces', id)
}
