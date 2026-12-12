// 서비스 워커를 등록하고, 열려 있는 앱이 새 버전을 스스로 확인해 알리게 한다
import { registerSW } from 'virtual:pwa-register'

// 브라우저는 페이지를 새로 열 때만 SW 갱신을 확인한다. 홈 화면 앱은 백그라운드에서
// 돌아올 때 새로 열리지 않으므로, 앞으로 돌아올 때와 켜 둔 동안 한 시간마다 직접 확인한다
const CHECK_INTERVAL_MS = 60 * 60 * 1000

let updateReady = false
const listeners = new Set<() => void>()

export function startUpdateWatch(): void {
  registerSW({
    immediate: true,
    // autoUpdate 라 새 SW 는 바로 활성화된다. 화면에 떠 있는 코드는 옛것이라 새로고침을 권한다.
    // 입력 중인 폼을 날리지 않도록 자동으로 새로고침하지 않는다
    onNeedReload() {
      updateReady = true
      for (const listener of listeners) listener()
    },
    onRegisteredSW(_swUrl, registration) {
      if (registration === undefined) return
      const check = (): void => {
        if (document.visibilityState !== 'visible' || !navigator.onLine) return
        // 오프라인 전환 직후 등으로 실패해도 다음 확인 때 다시 한다
        registration.update().catch(() => undefined)
      }
      document.addEventListener('visibilitychange', check)
      window.setInterval(check, CHECK_INTERVAL_MS)
    },
  })
}

export function subscribeUpdate(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isUpdateReady(): boolean {
  return updateReady
}
