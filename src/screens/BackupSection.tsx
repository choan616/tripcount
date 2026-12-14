// S10 설정의 구글 드라이브 백업 — 연결, 지금 백업, 복원. 구글 화면은 버튼을 눌렀을 때만 뜬다 (F-19)
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { openTripCountDB } from '../db/index.ts'
import {
  backupNow,
  countsOf,
  fetchBackup,
  lastBackupAt,
  NoBackupError,
  restoreBackup,
  setDriveLinked,
  wasDriveLinked,
  type BackupProgress,
} from '../backup/backup.ts'
import { connect, disconnect, googleDrive, hasGoogleClientId, isConnected, preloadGoogle } from '../backup/drive.ts'
import { askConfirm } from '../ui/confirm.ts'
import { errorMessage } from '../ui/Status.tsx'

export function formatBackupTime(iso: string): string {
  return new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function progressLabel(p: BackupProgress): string {
  switch (p.phase) {
    case 'read':
      return '기록 모으는 중…'
    case 'photos':
      return p.total === 0 ? '사진 확인 중…' : `사진 ${p.done + 1}/${p.total}장 옮기는 중…`
    case 'data':
      return '기록 올리는 중…'
    case 'cleanup':
      return '정리하는 중…'
    case 'download':
      return '백업 받는 중…'
    case 'save':
      return '기기에 저장하는 중…'
  }
}

export default function BackupSection(): React.JSX.Element {
  const navigate = useNavigate()
  const [linked, setLinked] = useState<boolean | null>(null)
  const [last, setLast] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const available = hasGoogleClientId()

  useEffect(() => {
    let alive = true
    void openTripCountDB().then(async (db) => {
      const [l, at] = await Promise.all([wasDriveLinked(db), lastBackupAt(db)])
      if (alive) {
        setLinked(l)
        setLast(at)
      }
    })
    // 버튼을 누른 뒤에 스크립트를 받으면 팝업 허용이 풀릴 수 있어 미리 받는다. 구글 화면은 띄우지 않는다
    if (available) preloadGoogle().catch(() => {})
    return () => {
      alive = false
    }
  }, [available])

  /** 토큰이 없으면(앱을 다시 열었거나 한 시간이 지남) 먼저 구글 연결부터. 버튼 누르기 안에서 불러야 팝업이 뜬다 */
  async function ensureConnected(): Promise<boolean> {
    if (isConnected()) return true
    const ok = await connect()
    if (!ok) setMessage({ text: '구글 연결을 마치지 못했어요. 다시 눌러 주세요.', error: true })
    else await setDriveLinked(await openTripCountDB(), true)
    return ok
  }

  async function run(job: () => Promise<void>): Promise<void> {
    setMessage(null)
    setBusy(isConnected() ? '준비하는 중…' : '구글에 연결하는 중…')
    try {
      await job()
    } catch (e) {
      setMessage({ text: e instanceof NoBackupError ? '드라이브에 아직 백업이 없어요.' : errorMessage(e), error: true })
    } finally {
      setBusy(null)
    }
  }

  function onConnect(): void {
    void run(async () => {
      if (await ensureConnected()) {
        setLinked(true)
        setMessage({ text: '연결했어요. 이제 지금 백업을 눌러 주세요.', error: false })
      }
    })
  }

  function onBackup(): void {
    void run(async () => {
      if (!(await ensureConnected())) return
      const now = new Date().toISOString()
      const counts = await backupNow(await openTripCountDB(), googleDrive, { now, onProgress: (p) => setBusy(progressLabel(p)) })
      setLast(now)
      setMessage({ text: `백업했어요. 여행 ${counts.trips}개, 지출 ${counts.expenses}건, 사진 ${counts.photos}장.`, error: false })
    })
  }

  function onRestore(): void {
    void run(async () => {
      if (!(await ensureConnected())) return
      setBusy(progressLabel({ phase: 'download' }))
      const fetched = await fetchBackup(googleDrive)
      const c = countsOf(fetched.backup)
      const ok = await askConfirm({
        title: `${formatBackupTime(fetched.backup.createdAt)} 백업으로 바꿀까요?`,
        message: `여행 ${c.trips}개, 지출 ${c.expenses}건, 사진 ${c.photos}장\n\n이 기기에 있는 기록은 모두 백업 내용으로 바뀌어요.`,
        confirmLabel: '바꾸기',
      })
      if (!ok) return
      await restoreBackup(await openTripCountDB(), googleDrive, fetched, (p) => setBusy(progressLabel(p)))
      void navigate('/', { replace: true })
    })
  }

  function onDisconnect(): void {
    disconnect()
    setLinked(false)
    setMessage(null)
    void openTripCountDB().then((db) => setDriveLinked(db, false))
  }

  return (
    <section className="list-section backup-section">
      <h2 className="section-title">백업</h2>
      {!available && <p className="field-hint">이 버전에는 구글 연결 정보가 들어 있지 않아 백업을 쓸 수 없어요.</p>}
      {available && linked === false && (
        <>
          <p className="field-hint">기록과 영수증 사진을 내 구글 드라이브의 'TripCount 백업' 폴더에 저장해요. 앱은 이 폴더에 만든 파일만 볼 수 있어요.</p>
          <button type="button" className="primary-button" disabled={busy !== null} onClick={onConnect}>
            Google 드라이브 연결
          </button>
        </>
      )}
      {available && linked === true && (
        <>
          <div className="backup-status">
            <p className="field-hint num">{last === null ? '아직 백업하지 않았어요.' : `마지막 백업 ${formatBackupTime(last)}`}</p>
            <button type="button" className="text-button backup-unlink" disabled={busy !== null} onClick={onDisconnect}>
              연결 끊기
            </button>
          </div>
          <div className="backup-actions">
            <button type="button" className="primary-button" disabled={busy !== null} onClick={onBackup}>
              지금 백업
            </button>
            <button type="button" className="secondary-button" disabled={busy !== null} onClick={onRestore}>
              복원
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
