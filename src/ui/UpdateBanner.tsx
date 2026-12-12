// 새 버전이 받아졌을 때 화면 위에 띄우는 새로고침 안내
import { useState, useSyncExternalStore } from 'react'
import { isUpdateReady, reloadToLatest, subscribeUpdate } from '../pwa/updates.ts'

export default function UpdateBanner(): React.JSX.Element | null {
  const ready = useSyncExternalStore(subscribeUpdate, isUpdateReady, () => false)
  const [busy, setBusy] = useState(false)
  if (!ready) return null
  return (
    <div className="update-banner" role="status">
      <span>새 버전이 있어요</span>
      <button
        type="button"
        className="update-banner-button"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          void reloadToLatest()
        }}
      >
        {busy ? '받는 중' : '새로고침'}
      </button>
    </div>
  )
}
