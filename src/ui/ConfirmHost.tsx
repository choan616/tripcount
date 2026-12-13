// 앱 모양 확인 창 — 브라우저 기본 confirm 대신 쓴다. main.tsx 에 한 번만 붙이고, 화면은 askConfirm 으로 부른다
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { answerConfirm, currentConfirm, subscribeConfirm, type ConfirmRequest } from './confirm.ts'

export function ConfirmDialog({ request }: { request: ConfirmRequest }): React.JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    // showModal 은 창을 맨 위 층에 올리고 뒤 화면을 못 누르게 막는다(아이폰 사파리 15.4 이상)
    if (dialog !== null && !dialog.open) dialog.showModal()
    return () => {
      if (dialog?.open === true) dialog.close()
    }
  }, [])
  const answer = (ok: boolean): void => answerConfirm(request.id, ok)
  const titleId = `confirm-title-${request.id}`
  const messageId = `confirm-message-${request.id}`
  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={request.message === undefined ? undefined : messageId}
      // Esc·안드로이드 뒤로 가기는 취소
      onCancel={(e) => {
        e.preventDefault()
        answer(false)
      }}
      // 창 바깥 어두운 곳을 누르면 취소. 창 안 여백을 누른 것은 target 이 안쪽 상자라 걸리지 않는다
      onClick={(e) => {
        if (e.target === e.currentTarget) answer(false)
      }}
    >
      <div className="confirm-card">
        <h2 id={titleId} className="confirm-title">
          {request.title}
        </h2>
        {request.message !== undefined && (
          <p id={messageId} className="confirm-message">
            {request.message}
          </p>
        )}
        <div className="confirm-actions">
          {/* 되돌릴 수 없는 일이 많아 처음 초점은 취소에 둔다 */}
          <button type="button" className="confirm-button confirm-cancel" autoFocus onClick={() => answer(false)}>
            {request.cancelLabel ?? '취소'}
          </button>
          <button
            type="button"
            className={`confirm-button ${request.tone === 'primary' ? 'confirm-primary' : 'confirm-danger'}`}
            onClick={() => answer(true)}
          >
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}

export default function ConfirmHost(): React.JSX.Element | null {
  const request = useSyncExternalStore(subscribeConfirm, currentConfirm, currentConfirm)
  return request === null ? null : <ConfirmDialog key={request.id} request={request} />
}
