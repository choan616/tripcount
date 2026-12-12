// 새 버전이 받아졌을 때 화면 위에 띄우는 새로고침 안내
import { useState, useSyncExternalStore } from 'react'
import { isUpdateReady, reloadToLatest, subscribeUpdate } from '../pwa/updates.ts'
import { Icon } from './icons.tsx'

export default function UpdateBanner(): React.JSX.Element | null {
  const ready = useSyncExternalStore(subscribeUpdate, isUpdateReady, () => false)
  const [busy, setBusy] = useState(false)
  // 닫으면 이번에 앱을 연 동안은 다시 띄우지 않는다. 다음에 열 때 또 확인한다
  const [dismissed, setDismissed] = useState(false)
  if (!ready || dismissed) return null
  return (
    <div className="update-banner" role="status">
      <span>새 버전이 있어요</span>
      <span className="update-banner-actions">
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
        <button type="button" className="update-banner-close" aria-label="안내 닫기" onClick={() => setDismissed(true)}>
          <Icon name="close" />
        </button>
      </span>
    </div>
  )
}
