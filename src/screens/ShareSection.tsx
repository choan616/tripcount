// S2 여행 편집의 '동행자와 같이 쓰기' — 공유 시작, 동행자 초대(메일·링크), 지금 맞추기, 이 기기에서 공유 끊기 (D-47~D-49)
import { useState } from 'react'
import { canPickSharedFiles, hasGoogleClientId } from '../backup/drive.ts'
import { openTripCountDB } from '../db/index.ts'
import { beginSharing, ensureGoogle, inviteCompanion, joinUrl, syncTrip } from '../share/google.ts'
import { getShareLink, stopSharing } from '../share/sync.ts'
import { errorMessage } from '../ui/Status.tsx'
import { askConfirm } from '../ui/confirm.ts'
import { useLoad } from '../ui/useLoad.ts'
import { formatBackupTime } from './BackupSection.tsx'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function ShareSection({ tripId }: { tripId: string }): React.JSX.Element {
  const [state, reload] = useLoad((db) => getShareLink(db, tripId), [tripId])
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [email, setEmail] = useState('')

  async function run(label: string, job: () => Promise<string | null>): Promise<void> {
    setMessage(null)
    setBusy(label)
    try {
      const text = await job()
      if (text !== null) setMessage({ text, error: false })
    } catch (e) {
      setMessage({ text: errorMessage(e), error: true })
    } finally {
      setBusy(null)
      reload()
    }
  }

  if (!hasGoogleClientId()) {
    return (
      <section className="list-section">
        <h2 className="section-title">동행자와 같이 쓰기</h2>
        <p className="field-hint">이 버전에는 구글 연결 정보가 들어 있지 않아 공유를 쓸 수 없어요.</p>
      </section>
    )
  }
  if (state.status !== 'ready') return <section className="list-section" aria-busy="true" />
  const link = state.data

  function onStart(): void {
    void run('공유 파일 만드는 중…', async () => {
      if (!(await ensureGoogle())) return '구글 연결을 마치지 못했어요. 다시 눌러 주세요.'
      await beginSharing(tripId)
      return '공유를 시작했어요. 이제 동행자를 초대해 주세요.'
    })
  }

  function onInvite(): void {
    if (link === undefined) return
    if (!EMAIL.test(email.trim())) {
      setMessage({ text: '동행자의 구글 계정 메일 주소를 적어 주세요.', error: true })
      return
    }
    void run('초대하는 중…', async () => {
      if (!(await ensureGoogle())) return '구글 연결을 마치지 못했어요. 다시 눌러 주세요.'
      await inviteCompanion(tripId, link.fileId, email)
      setEmail('')
      return `${email.trim()} 에게 드라이브 초대 메일을 보냈어요. 메일의 링크를 휴대폰에서 열면 돼요.`
    })
  }

  function onShareLink(): void {
    if (link === undefined) return
    const url = joinUrl(link.fileId)
    void run('링크 준비 중…', async () => {
      if (navigator.share !== undefined) {
        try {
          await navigator.share({ title: 'TripCount 여행 같이 쓰기', text: '이 링크를 열고 공유받은 여행 열기를 눌러 주세요.', url })
          return null
        } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') return null
        }
      }
      await navigator.clipboard.writeText(url)
      return '링크를 복사했어요. 초대 메일을 받은 동행자에게 보내 주세요.'
    })
  }

  function onSync(): void {
    void run('맞추는 중…', async () => {
      const r = await syncTrip(tripId, true)
      if (r === null) return '구글 연결을 마치지 못했어요. 다시 눌러 주세요.'
      const done = r.applied === 0 ? '맞췄어요. 새로 받은 기록은 없어요.' : `맞췄어요. 기록 ${r.applied}건을 받았어요.`
      return r.photoError === undefined ? done : `${done} 영수증 사진은 올리지 못했어요. ${r.photoError}`
    })
  }

  async function onStop(): Promise<void> {
    const ok = await askConfirm({
      title: '이 기기에서 공유를 끊을까요?',
      message: '이 기기의 기록은 남고, 동행자 기기와 드라이브 파일도 그대로예요. 다시 같이 쓰려면 초대를 다시 받아야 해요.',
      confirmLabel: '끊기',
    })
    if (!ok) return
    void run('공유 끊는 중…', async () => {
      await stopSharing(await openTripCountDB(), tripId)
      return '이 기기에서 공유를 끊었어요.'
    })
  }

  return (
    <section className="list-section share-section">
      <h2 className="section-title">동행자와 같이 쓰기</h2>
      {link === undefined ? (
        <>
          <p className="field-hint">
            이 여행의 일정과 지출을 내 구글 드라이브의 'TripCount 공유' 폴더에 파일로 두고, 초대한 동행자와 함께 고쳐요. 동행자도 구글 계정이 있어야 해요. 영수증 사진은 'TripCount 공유 사진' 폴더에 올려 동행자가 드라이브에서 볼 수 있게 해요.
          </p>
          <button type="button" className="secondary-button" disabled={busy !== null} onClick={onStart}>
            공유 시작
          </button>
        </>
      ) : (
        <>
          <p className="field-hint num">
            공유 중이에요. {link.lastSyncedAt === undefined ? '' : `마지막으로 맞춘 시각 ${formatBackupTime(link.lastSyncedAt)}.`}
          </p>
          <label className="field">
            <span className="field-label">동행자 초대</span>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              placeholder="동행자 구글 계정 메일"
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => {
                // 여행 편집 폼 안이라 Enter 가 저장으로 넘어가지 않게 막는다
                if (e.key === 'Enter') {
                  e.preventDefault()
                  onInvite()
                }
              }}
            />
            <span className="field-hint">드라이브가 동행자에게 편집 권한 초대 메일을 보내요. 동행자는 메일의 링크를 열고 '공유받은 여행 열기'를 누르면 돼요.</span>
          </label>
          <div className="backup-actions">
            <button type="button" className="secondary-button" disabled={busy !== null} onClick={onInvite}>
              초대
            </button>
            <button type="button" className="secondary-button" disabled={busy !== null} onClick={onShareLink}>
              링크 보내기
            </button>
          </div>
          {!canPickSharedFiles() && <p className="field-hint">이 버전은 공유받기 설정이 빠져 있어 동행자가 아직 열 수 없어요.</p>}
          <div className="button-row">
            <button type="button" className="text-button strong" disabled={busy !== null} onClick={onSync}>
              지금 맞추기
            </button>
            <button type="button" className="text-button" disabled={busy !== null} onClick={() => void onStop()}>
              이 기기에서 공유 끊기
            </button>
          </div>
        </>
      )}
      {busy !== null && (
        <p className="status-line" role="status">
          {busy}
        </p>
      )}
      {message !== null && (
        <div className="notice" role={message.error ? 'alert' : 'status'}>
          {message.text}
        </div>
      )}
    </section>
  )
}
