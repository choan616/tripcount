// 글을 기기 공유 창(카카오톡·메시지 등)으로 넘기고, 공유 창이 없으면 클립보드에 복사한다 — 전송은 사용자가 고른 앱에서 직접 한다 (D-82)

export type TextDelivery = 'shared' | 'copied' | 'cancelled' | 'failed'

export function canShareText(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
}

/**
 * 사파리는 사용자 누르기 직후에만 공유를 허락하므로, 부르기 전에 await 하지 않는다.
 * title 을 같이 넘기면 앱에 따라 제목이 글 앞에 따로 붙어 text 만 넘긴다
 */
export async function sendText(text: string): Promise<TextDelivery> {
  if (canShareText()) {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      // NotAllowedError 등은 복사로 넘어간다
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
