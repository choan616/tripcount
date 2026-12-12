// 공유받은 여행 열기 — S10 설정의 버튼과, 초대 링크(?join=)로 들어왔을 때 S1 위에 뜨는 안내 (D-47)
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { canPickSharedFiles, preloadGoogle, preloadPicker } from '../backup/drive.ts'
import { openSharedTrip } from '../share/google.ts'
import { errorMessage } from '../ui/Status.tsx'

/** 버튼을 누른 뒤에 스크립트를 받으면 팝업 허용이 풀릴 수 있어, 공유받기 버튼이 보일 때 미리 받는다 */
function usePreload(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return
    preloadGoogle().catch(() => {})
    preloadPicker().catch(() => {})
  }, [enabled])
}

function useOpenShared(): { busy: boolean; error: string | null; open: (fileId?: string) => void } {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  function open(fileId?: string): void {
    setBusy(true)
    setError(null)
    openSharedTrip(fileId)
      .then((tripId) => {
        if (tripId !== null) void navigate(`/trips/${tripId}`, { replace: true })
      })
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(false))
  }
  return { busy, error, open }
}

/** S10 — 초대 메일을 받았지만 링크 없이 앱을 열었을 때 */
export function JoinShareSection(): React.JSX.Element {
  const available = canPickSharedFiles()
  usePreload(available)
  const { busy, error, open } = useOpenShared()
  return (
    <section className="list-section">
      <h2 className="section-title">공유받은 여행</h2>
      {!available ? (
        <p className="field-hint">이 버전에는 공유받기 설정이 들어 있지 않아 공유받은 여행을 열 수 없어요.</p>
      ) : (
        <>
          <p className="field-hint">동행자에게 드라이브 초대를 받았다면, 구글 파일 고르기 창에서 'TripCount 공유' 파일을 골라 이 기기로 가져와요.</p>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => open()}>
            공유받은 여행 열기
          </button>
        </>
      )}
      {error !== null && (
        <div className="notice" role="alert">
          {error}
        </div>
      )}
    </section>
  )
}

/** S1 — 초대 링크(?join=<드라이브 파일 id>)로 들어오면 그 파일만 보이는 고르기 창으로 연다 */
export function JoinShareNotice(): React.JSX.Element | null {
  const [params, setParams] = useSearchParams()
  const fileId = params.get('join')
  const available = canPickSharedFiles()
  usePreload(fileId !== null && available)
  const { busy, error, open } = useOpenShared()
  if (fileId === null) return null
  const dismiss = (): void => setParams({}, { replace: true })
  return (
    <div className="notice join-notice" role="status">
      {available ? (
        <>
          <span className="notice-text">동행자가 여행 가계부를 같이 쓰자고 했어요. 구글 계정으로 연결한 뒤 고르기 창에서 파일을 골라 주세요.</span>
          <button type="button" className="notice-link" disabled={busy} onClick={() => open(fileId)}>
            공유받은 여행 열기
          </button>
          <button type="button" className="notice-link" disabled={busy} onClick={dismiss}>
            나중에
          </button>
        </>
      ) : (
        <>
          <span className="notice-text">이 버전에서는 공유받은 여행을 열 수 없어요.</span>
          <Link to="/" replace className="notice-link">
            닫기
          </Link>
        </>
      )}
      {error !== null && (
        <span className="notice-text" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}
