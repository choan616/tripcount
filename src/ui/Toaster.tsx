// 저장 알림을 화면 아래에 띄우는 자리 — main.tsx 에 한 번만 붙인다. 새 버전 띠와 + 버튼을 가리지 않게 그 위에 뜬다
import { useSyncExternalStore } from 'react'
import { currentToast, dismissToast, subscribeToast } from './toast.ts'

export default function Toaster(): React.JSX.Element {
  const toast = useSyncExternalStore(subscribeToast, currentToast, currentToast)
  // 읽기 프로그램이 알림을 놓치지 않게 role=status 상자는 늘 두고 안의 글만 바꾼다
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast !== null && (
        <button
          key={toast.id}
          type="button"
          className={toast.leaving ? 'toast toast-leaving' : 'toast'}
          onClick={dismissToast}
        >
          {toast.text}
        </button>
      )}
    </div>
  )
}
