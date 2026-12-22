// 일정 탭 사용 안내 문구를 한곳에 모은다 — 지금은 탭에 들어올 때 토스트로 잠깐 보이고, 나중에 첫 사용자 안내 화면으로 옮긴다
/** 안내 토스트가 보이는 시간(ms). 글이 길어 보통 알림보다 길게 둔다 */
export const SCHEDULE_GUIDE_MS = 5000

/** 줄 밀기 안내. 일정이 하나라도 있으면 보인다 */
export const GUIDE_SWIPE = '일정을 왼쪽으로 밀면 수정·삭제가 나와요'
/** 끌기 안내 — 같은 날 순서 바꾸기와 다른 날로 옮기기 */
export const GUIDE_DRAG_ORDER = '일정 이름을 길게 눌러 끌면 순서가 바뀌고, 위 날짜에 놓으면 그날로 옮겨요.'
/** 끌기 안내 — 그날 일정이 하나뿐이라 다른 날로 옮기기만 */
export const GUIDE_DRAG_DAY = '일정 이름을 길게 눌러 끌어 위 날짜에 놓으면 그날로 옮겨요.'

/** 그날 일정 수와 날짜 칩 수에 맞는 안내 글. 일정이 없으면 안내할 게 없어 null */
export function scheduleGuide(itemCount: number, tabCount: number): string | null {
  if (itemCount === 0) return null
  const drag = itemCount > 1 ? GUIDE_DRAG_ORDER : tabCount > 1 ? GUIDE_DRAG_DAY : ''
  return drag === '' ? GUIDE_SWIPE : `${drag} ${GUIDE_SWIPE}`
}
