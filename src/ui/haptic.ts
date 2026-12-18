// 손끝 진동 — 진동 API 가 있는 기기(안드로이드 크롬)만 짧게 떤다. 아이폰 사파리는 진동 API 가 없어 아무 일 없음 (D-100)

/** ms 만큼 짧게 떨게 한다. navigator.vibrate 가 없는 기기(아이폰 등)에선 아무 일도 없다 */
export function haptic(ms = 10): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms)
}
