// 시작 화면 걷기 — index.html 의 #splash 를 앱이 열린 뒤 최소 시간까지 보인 다음 흐리게 지운다 (D-70)

/** 페이지를 열기 시작한 때부터 시작 화면을 보이는 최소 시간. 아이폰 시작 화면 그림이 뜬 시간도 여기 든다 */
export const SPLASH_MIN_MS = 1000
/** index.html 의 #splash transition 과 같은 길이 */
export const SPLASH_FADE_MS = 300

/** 지금까지 흐른 시간(ms)에서 시작 화면을 더 보일 시간 */
export function splashWait(elapsedMs: number, minMs = SPLASH_MIN_MS): number {
  return Math.max(0, minMs - elapsedMs)
}

export function hideSplash(): void {
  const el = document.getElementById('splash')
  if (el === null) return
  // 아이폰 홈 화면 앱이 아니면 CSS 가 숨겨 두었다. 기다릴 것 없이 뗀다
  if (getComputedStyle(el).display === 'none') {
    el.remove()
    return
  }
  window.setTimeout(() => {
    el.classList.add('is-leaving')
    window.setTimeout(() => el.remove(), SPLASH_FADE_MS)
  }, splashWait(performance.now()))
}
