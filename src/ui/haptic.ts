// 손끝 진동 — 안드로이드는 Vibration API, 아이폰(사파리에 진동 API 없음)은 iOS 18 스위치 칸을 눌러 '틱'을 낸다 (D-100)

/**
 * 짧게 떨게 한다. 안드로이드 크롬은 navigator.vibrate 로 ms 만큼,
 * 아이폰은 보이지 않는 `<input type="checkbox" switch>` 의 label 을 눌러 시스템 스위치 촉감을 빌린다(길이는 고를 수 없음).
 * 둘 다 안 되는 기기(PC 등)에선 아무 일도 없다
 */
export function haptic(ms = 10): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(ms)
    return
  }
  if (typeof document === 'undefined' || !isAppleTouch()) return
  const label = document.createElement('label')
  label.setAttribute('aria-hidden', 'true')
  label.style.display = 'none'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  label.appendChild(input)
  document.head.appendChild(label)
  label.click()
  label.remove()
}

/** 아이폰·아이패드(데스크톱 모드 아이패드는 Macintosh + 터치로 온다) */
function isAppleTouch(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}
