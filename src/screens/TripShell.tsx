// 여행 안 화면의 틀 — 여행을 읽어 하위 탭(일정·지출·결산·준비물)에 넘기고, 아래 탭 막대와 추가 메뉴(일정 탭이면 일정 추가, 영수증 찍기·앨범·직접 입력)를 그린다
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { isConnected } from '../backup/drive.ts'
import type { Trip } from '../db/schema.ts'
import { addReceipts } from '../receipt/batch.ts'
import { syncTrip } from '../share/google.ts'
import { getShareLink } from '../share/sync.ts'
import { formatTripRange } from '../trip/dates.ts'
import { Icon } from '../ui/icons.tsx'
import { entryDate, ExpenseEntry } from './ExpenseFormScreen.tsx'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { useLoad } from '../ui/useLoad.ts'
import { Garnish } from '../ui/Salad.tsx'

/** 동행자와 공유 중인 여행의 맞추기 상태. 공유하지 않는 여행은 null */
export interface ShareState {
  syncing: boolean
  error: string | null
  /** 버튼으로 맞춘다. 구글 연결이 끊겼으면 연결 창부터 띄운다 */
  sync: () => void
}

export interface TripContext {
  trip: Trip
  share: ShareState | null
}

export function useTrip(): TripContext {
  return useOutletContext<TripContext>()
}

/** 여행 안 화면 위쪽 막대 — 뒤로(여행 목록), 여행 이름·기간, (공유 중이면) 맞추기, 편집 */
export function TripBar({ trip }: { trip: Trip }): React.JSX.Element {
  const { share } = useTrip()
  return (
    <header className="hero-bar">
      <Link to="/" className="icon-button" aria-label="여행 목록으로">
        <Icon name="back" />
      </Link>
      <div className="hero-bar-text">
        <div className="title-line">
          <h1 className="screen-title">{trip.name}</h1>
          <Garnish />
        </div>
        <div className="screen-sub num">
          {formatTripRange(trip)}
          {trip.travelers.length > 1 && ` · 동행 ${trip.travelers.length}명`}
          {share !== null && (share.syncing ? ' · 맞추는 중…' : ' · 공유 중')}
        </div>
      </div>
      {share !== null && (
        <button type="button" className="icon-button" aria-label="동행자와 맞추기" disabled={share.syncing} onClick={share.sync}>
          <Icon name="sync" />
        </button>
      )}
      <Link to={`/trips/${trip.id}/edit`} className="icon-button" aria-label="여행 편집">
        <Icon name="edit" />
      </Link>
    </header>
  )
}

/** 머리 안 위쪽 막대와 맞추기 실패 알림 */
export function TripHeader({ trip }: { trip: Trip }): React.JSX.Element {
  const { share } = useTrip()
  return (
    <>
      <TripBar trip={trip} />
      {share !== null && share.error !== null && (
        <div className="notice" role="alert">
          {share.error}
        </div>
      )}
    </>
  )
}

export default function TripShell(): React.JSX.Element {
  const { tripId = '' } = useParams()
  // 맞추기로 이 기기 기록이 바뀌면 올려 여행과 하위 화면을 다시 읽게 한다
  const [dataTick, setDataTick] = useState(0)
  const [state] = useLoad((db) => db.get('trips', tripId), [tripId, dataTick])
  const [shareLink, reloadShare] = useLoad((db) => getShareLink(db, tripId), [tripId])
  const shared = shareLink.status === 'ready' && shareLink.data !== undefined
  const [syncing, setSyncing] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const syncingRef = useRef(false)
  const [params] = useSearchParams()
  // 일정 편집(S4)·지출 입력(S6)은 저장 버튼이 아래에 있어 탭 막대와 추가 버튼을 숨긴다
  const editingSchedule = useMatch('/trips/:tripId/schedule/:itemId') !== null
  const editingExpense = useMatch('/trips/:tripId/expenses/:expenseId') !== null
  // S7 영수증 확인도 아래에 저장 버튼이 있다
  const reviewing = useMatch('/trips/:tripId/receipts') !== null
  // 일정 탭에서는 + 메뉴 맨 앞에 '일정 추가'를 더한다 (D-137)
  const onSchedule = useMatch('/trips/:tripId/schedule') !== null
  const editing = editingSchedule || editingExpense || reviewing
  // + 메뉴 '직접 입력'은 지금 화면 위에 시트로 연다. 같은 주소에 기록(state)만 하나 쌓아 뒤로 가기로 닫힌다 (D-95)
  const location = useLocation()
  const entrySheet = (location.state as { entrySheet?: { date?: string } } | null)?.entrySheet
  const sheetOpen = entrySheet !== undefined && !editing
  // 입력 중에는 자동 맞추기로 다시 읽지 않는다. 다시 읽으면 폼이 날아간다
  const busy = editing || sheetOpen
  const editingRef = useRef(busy)
  editingRef.current = busy

  const runSync = useCallback(
    (interactive: boolean) => {
      if (syncingRef.current) return
      syncingRef.current = true
      setSyncing(true)
      setSyncError(null)
      syncTrip(tripId, interactive)
        .then((r) => {
          if (r === null) {
            if (interactive) setSyncError('맞추지 못했어요. 구글 연결을 마치지 못했어요. 다시 눌러 주세요.')
            return
          }
          // 받은 기록이 있으면 다시 읽는다. 입력 화면이 열려 있으면 폼이 날아가니 자동 맞추기는 입력 화면에서 돌지 않는다
          if (r.applied > 0) setDataTick((n) => n + 1)
          // 기록은 맞췄고 영수증 사진만 못 올렸다. 다음 맞추기에서 다시 올린다 (D-61)
          if (r.photoError !== undefined) setSyncError(`영수증 사진을 올리지 못했어요. ${r.photoError}`)
          reloadShare()
        })
        .catch((e: unknown) => setSyncError(`맞추지 못했어요. ${errorMessage(e)}`))
        .finally(() => {
          syncingRef.current = false
          setSyncing(false)
        })
    },
    [tripId, reloadShare],
  )

  // 자동 맞추기 — 여행을 열 때, 입력 화면에서 돌아올 때, 앱이 앞으로 올 때. 구글 토큰이 살아 있을 때만(구글 화면을 불쑥 띄우지 않는다, D-50)
  useEffect(() => {
    if (shared && !busy && isConnected()) runSync(false)
  }, [shared, busy, runSync])
  useEffect(() => {
    if (!shared) return
    const onVisible = (): void => {
      if (document.visibilityState === 'visible' && !editingRef.current && isConnected()) runSync(false)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [shared, runSync])
  const [menuOpen, setMenuOpen] = useState(false)
  const navigate = useNavigate()
  // S3 에서 보던 날짜 칩이 날짜면 새 지출의 기본 날짜로 넘긴다. 준비·기간 밖 칩이나 다른 탭은 오늘
  const day = params.get('day')
  const openEntry = (): void => {
    setMenuOpen(false)
    void navigate({ pathname: location.pathname, search: location.search }, { state: { entrySheet: { date: day ?? undefined } } })
  }
  // 일정 추가 — 보던 날짜 칩(day)을 들고 가 편집 화면이 그날로 연다. 칩을 안 골랐으면 편집 화면이 처음 열 칩의 날로 정한다
  const openSchedule = (): void => {
    setMenuOpen(false)
    void navigate(`/trips/${tripId}/schedule/new${day === null ? '' : `?day=${encodeURIComponent(day)}`}`)
  }
  const closeEntry = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) void navigate(-1)
    else void navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null })
  }, [navigate, location.pathname, location.search])

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <LoadError error={state.error} />
  if (state.data === undefined) {
    return (
      <div className="screen-body">
        <p>여행을 찾지 못했어요. 지워졌을 수 있어요.</p>
        <Link to="/">여행 목록으로</Link>
      </div>
    )
  }

  const trip = state.data
  const context: TripContext = { trip, share: shared ? { syncing, error: syncError, sync: () => runSync(true) } : null }
  const pickFiles = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    setMenuOpen(false)
    if (files.length === 0) return
    addReceipts(trip, files)
    void navigate(`/trips/${trip.id}/receipts`)
  }
  return (
    <div className={editing ? 'screen' : 'screen has-fab'}>
      <Outlet context={context} />
      {!editing && <div className={menuOpen ? 'fab-scrim is-open' : 'fab-scrim'} onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      {/* 부채꼴 메뉴 — 추가 버튼 둘레 사분원에 동그라미 셋(일정 탭은 넷)이 차례로 펼쳐진다. 이름은 동그라미 안 작은 글자로만 (D-93·137) */}
      {!editing && (
        <div className={`fab-fan${onSchedule ? ' fan-four' : ''}${menuOpen ? ' is-open' : ''}`} role="menu" aria-label={onSchedule ? '추가' : '지출 추가'} inert={!menuOpen}>
          {onSchedule && (
            <button type="button" className="fan-item fan-0" role="menuitem" aria-label="일정 추가" onClick={openSchedule}>
              <Icon name="calendar" />
              <span className="fan-label" aria-hidden="true">일정</span>
            </button>
          )}
          <label className="fan-item fan-1" role="menuitem" aria-label="영수증 찍기">
            <Icon name="camera" />
            <span className="fan-label" aria-hidden="true">촬영</span>
            <input type="file" accept="image/*" capture="environment" hidden onChange={pickFiles} />
          </label>
          <label className="fan-item fan-2" role="menuitem" aria-label="앨범에서 여러 장">
            <Icon name="image" />
            <span className="fan-label" aria-hidden="true">앨범</span>
            <input type="file" accept="image/*" multiple hidden onChange={pickFiles} />
          </label>
          <button type="button" className="fan-item fan-3" role="menuitem" aria-label="직접 입력" onClick={openEntry}>
            <Icon name="pen" />
            <span className="fan-label" aria-hidden="true">입력</span>
          </button>
        </div>
      )}
      {!editing && (
        <button type="button" className="fab" aria-label={menuOpen ? '메뉴 닫기' : onSchedule ? '추가' : '지출 추가'} aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
          <Icon name="plus" size={24} />
        </button>
      )}
      {sheetOpen && <ExpenseEntry trip={trip} defaultDate={entryDate(entrySheet.date)} variant="sheet" onClose={closeEntry} />}
      {!editing && (
      <nav className="tab-bar" aria-label="여행 탭">
        <NavLink to="schedule" className="tab">
          <Icon name="calendar" />
          일정
        </NavLink>
        <NavLink to="expenses" className="tab">
          <Icon name="list" />
          지출
        </NavLink>
        <NavLink to="summary" className="tab">
          <Icon name="chart" />
          결산
        </NavLink>
        <NavLink to="checklist" className="tab">
          <Icon name="checklist" />
          준비물
        </NavLink>
      </nav>
      )}
    </div>
  )
}
