// 일정 편집 → 찜한 장소 페이지에서 고르기 → 일정 편집으로 돌아올 때 고른 장소를 건네는 자리 (D-138)
// 고른 장소 id 는 앱 메모리에만 둔다. 적던 일정 내용은 편집 화면이 브라우저 기록(history state)에 담아 둔다
import type { ScheduleForm } from './form.ts'

/** 찜한 장소 페이지로 떠나기 전 편집 화면이 기록에 남기는 적던 내용 */
export interface ScheduleDraft {
  form: ScheduleForm
  repeat: boolean
  /** 앞서 찜한 장소에서 골라 둔 장소 */
  pickedId: string | null
}

let pending: string | null = null

/** 찜한 장소 페이지에서 '고르기'를 누르면 부른다 */
export function setPendingPick(placeId: string): void {
  pending = placeId
}

/** 편집 화면이 돌아와 읽는다. 지우지 않는다 — React StrictMode 가 초기값 함수를 두 번 부른다 */
export function peekPendingPick(): string | null {
  return pending
}

/** 편집 화면이 고른 장소를 채운 뒤 지운다 */
export function clearPendingPick(): void {
  pending = null
}

/** history state 에서 적던 내용을 꺼낸다. 모양이 다르면 없는 것으로 본다 */
export function readDraft(state: unknown): ScheduleDraft | null {
  const d = (state as { scheduleDraft?: unknown } | null)?.scheduleDraft as Partial<ScheduleDraft> | undefined
  if (d === undefined || d === null || typeof d !== 'object' || d.form === undefined || typeof d.repeat !== 'boolean') return null
  return { form: d.form, repeat: d.repeat, pickedId: typeof d.pickedId === 'string' ? d.pickedId : null }
}
