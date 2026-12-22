// 저장 알림을 화면 아래에 띄우는 자리 — main.tsx 에 한 번만 붙인다. 새 버전 띠와 + 버튼을 가리지 않게 그 위에 뜬다
import { useSyncExternalStore } from 'react'
import { currentToast, dismissToast, runToastAction, subscribeToast } from './toast.ts'

export default function Toaster(): React.JSX.Element {
  const toast = useSyncExternalStore(subscribeToast, currentToast, currentToast)
  // 읽기 프로그램이 알림을 놓치지 않게 role=status 상자는 늘 두고 안의 글만 바꾼다
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast !== null && toast.action !== undefined && (
        // 버튼이 달린 알림은 글을 눌러도 닫히지 않는다 — 버튼 옆을 잘못 눌러 되돌릴 틈을 잃지 않게
        <div key={toast.id} className={toast.leaving ? 'toast toast-action toast-leaving' : 'toast toast-action'}>
          <span className="toast-text">{toast.text}</span>
          <button type="button" className="toast-button" onClick={runToastAction}>
            {toast.action.label}
          </button>
        </div>
      )}
      {toast !== null && toast.action === undefined && (
        <button
          key={toast.id}
          type="button"
          className={`toast${toast.tone === 'guide' ? ' toast-guide' : ''}${toast.leaving ? ' toast-leaving' : ''}`}
          onClick={dismissToast}
        >
          {toast.text}
        </button>
      )}
    </div>
  )
}
