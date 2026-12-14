// S3 '일행에게 알리기' 창 — 만들어 둔 글을 고쳐서 공유 창(카카오톡·메시지 등)으로 넘긴다. 앱이 직접 보내지 않는다 (F-30, D-82)
import { useEffect, useRef, useState } from 'react'
import { canShareText, sendText } from '../share/sendText.ts'

export default function NoticeDialog({ initialText, onClose }: { initialText: string; onClose: () => void }): React.JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState(initialText)
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null)
  const share = canShareText()
  useEffect(() => {
    const dialog = ref.current
    if (dialog !== null && !dialog.open) dialog.showModal()
    return () => {
      if (dialog?.open === true) dialog.close()
    }
  }, [])

  function onSend(): void {
    setStatus(null)
    // 누른 직후에 공유 창을 열어야 해서 await 없이 바로 부른다
    void sendText(text.trim()).then((result) => {
      if (result === 'shared') onClose()
      else if (result === 'copied') setStatus({ text: '글을 복사했어요. 카카오톡이나 문자 창에 붙여 넣어 보내 주세요.', error: false })
      else if (result === 'failed') setStatus({ text: '복사하지 못했어요. 글 칸을 길게 눌러 직접 복사해 주세요.', error: true })
    })
  }

  return (
    <dialog
      ref={ref}
      className="confirm-dialog notice-dialog"
      aria-labelledby="notice-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="confirm-card">
        <h2 id="notice-title" className="confirm-title">
          일행에게 알리기
        </h2>
        <p className="confirm-message">
          {share
            ? '보낼 앱(카카오톡·메시지 등)을 고르면 그 앱에 글이 들어가요. 보내기는 그 앱에서 직접 눌러요.'
            : '글을 복사해 카카오톡이나 문자 창에 붙여 넣어 보내요.'}
        </p>
        <label className="visually-hidden" htmlFor="notice-text">
          보낼 글
        </label>
        <textarea id="notice-text" className="notice-text" value={text} rows={9} onChange={(e) => setText(e.target.value)} />
        {status !== null && (
          <p className={status.error ? 'field-error' : 'field-hint'} role="status">
            {status.text}
          </p>
        )}
        <div className="confirm-actions">
          <button type="button" className="confirm-button confirm-cancel" onClick={onClose}>
            닫기
          </button>
          {/* 처음 초점을 글 칸에 두면 아이폰 키보드가 먼저 올라와 보내기 버튼을 가린다 */}
          <button type="button" className="confirm-button confirm-primary" autoFocus disabled={text.trim() === ''} onClick={onSend}>
            {share ? '보낼 앱 고르기' : '글 복사'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
