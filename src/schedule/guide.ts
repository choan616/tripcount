// 일정 사용 안내 문구를 한곳에 모은다 — 일정 탭 끌기·밀기는 지금 탭에 들어올 때 토스트로 잠깐 보이고, 나머지는 화면에서 뺀 설명이다. 나중에 첫 사용자 안내 화면으로 옮긴다
/** 안내 토스트가 보이는 시간(ms). 글이 길어 보통 알림보다 길게 둔다 */
export const SCHEDULE_GUIDE_MS = 5000

/** 토스트는 + 버튼 옆 한 줄에 맞춰야 해 짧게 쓴다(D-141). 자세한 설명은 아래 GUIDE_DETAIL 에 두고 첫 사용자 안내 화면에서 쓴다 */
export const GUIDE_SWIPE = '밀어서 수정·삭제'
export const GUIDE_DRAG_AND_SWIPE = '꾹 눌러 옮기고, 밀어서 수정·삭제'

/** 그날 일정 수와 날짜 칩 수에 맞는 한 줄 안내. 옮길 데가 없으면(일정 하나·날짜 하나) 밀기만. 일정이 없으면 null */
export function scheduleGuide(itemCount: number, tabCount: number): string | null {
  if (itemCount === 0) return null
  return itemCount > 1 || tabCount > 1 ? GUIDE_DRAG_AND_SWIPE : GUIDE_SWIPE
}

/** 토스트에서 줄인 자세한 끌기·밀기 설명(D-141). 첫 사용자 안내 화면을 만들 때 쓴다 */
export const GUIDE_DETAIL = {
  dragOrder: '일정 이름을 길게 눌러 끌면 순서가 바뀌고, 위 날짜에 놓으면 그날로 옮겨요.',
  dragDay: '일정 이름을 길게 눌러 끌어 위 날짜에 놓으면 그날로 옮겨요.',
  swipe: '일정을 왼쪽으로 밀면 수정·삭제가 나와요.',
} as const

/**
 * 일정 편집 화면에서 뺀 설명(D-138, choan '설명이 장황하게 많다'). 첫 사용자 안내 화면을 만들 때 쓴다
 */
export const FORM_TIPS = {
  time: '시간을 넣어 두면 나중에 그 시간대 영수증이 이 일정에 모여요.',
  location: '위치를 넣으면 일정 탭 지도에 번호 핀으로 보여요.',
  paste: '장소 칸에 구글 지도 주소를 붙여 넣으면 위치와 이름이 바로 들어가요. 좌표(34.68, 135.18)는 지도에서 고르기 검색 칸에 붙여 넣어요.',
  repeat: '호텔처럼 여러 번 갈 곳은 자주 가는 곳으로 찜해 두면 찜한 장소에서 다시 골라 넣을 수 있어요.',
} as const
