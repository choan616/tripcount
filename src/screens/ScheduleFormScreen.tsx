// S4 일정 편집 — 날짜, 시작·종료 시간, 이름, 장소, 위치(좌표), 메모. 장소가 있으면 '지도에서 보기'로 구글 지도를 연다 (F-03·27, v1-2). '다른 날에도 넣기'로 같은 일정을 다른 날에 복사한다 (D-79)
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { openTripCountDB } from '../db/index.ts'
import type { ScheduleItem } from '../db/schema.ts'
import { deleteScheduleItem, listScheduleItems, saveScheduleItemWithCopies } from '../db/trips.ts'
import { countryView } from '../map/route.ts'
import { placeSearchUrl } from '../maps.ts'
import { copyDays, defaultCopyDates, type CopyDay } from '../schedule/copy.ts'
import { formToItem, itemToForm, validateScheduleForm, type ScheduleForm, type ScheduleFormErrors } from '../schedule/form.ts'
import { formatMonthDay, weekdayKo } from '../trip/dates.ts'
import { askConfirm } from '../ui/confirm.ts'
import { Icon } from '../ui/icons.tsx'
import { showToast } from '../ui/toast.ts'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { useBack } from '../ui/useBack.ts'
import { useLoad } from '../ui/useLoad.ts'
import { LocationField } from './LocationField.tsx'
import { useTrip } from './TripShell.tsx'

function FieldError({ id, text }: { id: string; text: string | undefined }): React.JSX.Element | null {
  return text === undefined ? null : (
    <p id={id} className="field-error" role="alert">
      {text}
    </p>
  )
}

function dayLabel(date: string): string {
  return `${formatMonthDay(date)} (${weekdayKo(date)})`
}

/** 복사본을 넣은 날 알림 글. 두 날까지는 날짜를, 더 많으면 날 수를 보인다 */
export function copiedToast(dates: readonly string[]): string {
  return dates.length <= 2 ? `${dates.map(formatMonthDay).join('·')}에도 넣었어요` : `${dates.length}일에 더 넣었어요`
}

/** '다른 날에도 넣기' 창 — 여행 날짜를 고르면 저장하면서 그날마다 복사본을 넣는다 (D-79) */
export function CopyDaysDialog({
  days,
  initial,
  busy,
  onCancel,
  onConfirm,
}: {
  days: readonly CopyDay[]
  initial: readonly string[]
  busy: boolean
  onCancel: () => void
  onConfirm: (dates: string[]) => void
}): React.JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(initial))
  useEffect(() => {
    const dialog = ref.current
    if (dialog !== null && !dialog.open) dialog.showModal()
    return () => {
      if (dialog?.open === true) dialog.close()
    }
  }, [])
  const toggle = (date: string): void =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(date)) next.delete(date)
      else next.add(date)
      return next
    })
  const chosen = days.filter((d) => !d.already && picked.has(d.date)).map((d) => d.date)
  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby="copy-days-title"
      aria-describedby="copy-days-message"
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div className="confirm-card">
        <h2 id="copy-days-title" className="confirm-title">
          다른 날에도 넣기
        </h2>
        <p id="copy-days-message" className="confirm-message">
          이름·시간·장소·위치·메모를 그대로 넣어요. 넣은 뒤에는 날마다 따로 고쳐요.
        </p>
        <ul className="copy-days">
          {days.map((d) => (
            <li key={d.date}>
              <label className={`copy-day${d.already ? ' is-already' : ''}`}>
                <input
                  type="checkbox"
                  checked={!d.already && picked.has(d.date)}
                  disabled={d.already || busy}
                  onChange={() => toggle(d.date)}
                />
                <span className="copy-day-date">{dayLabel(d.date)}</span>
                {d.already && <span className="copy-day-note">이미 있어요</span>}
              </label>
            </li>
          ))}
        </ul>
        <div className="confirm-actions">
          <button type="button" className="confirm-button confirm-cancel" onClick={onCancel} disabled={busy}>
            취소
          </button>
          <button
            type="button"
            className="confirm-button confirm-primary"
            onClick={() => onConfirm(chosen)}
            disabled={busy || chosen.length === 0}
          >
            {chosen.length === 0 ? '날을 골라 주세요' : `${chosen.length}일에 넣기`}
          </button>
        </div>
      </div>
    </dialog>
  )
}

function Editor({ existing, defaultDate, items }: { existing: ScheduleItem | null; defaultDate: string; items: readonly ScheduleItem[] }): React.JSX.Element {
  const { trip } = useTrip()
  const navigate = useNavigate()
  const [form, setForm] = useState<ScheduleForm>(() =>
    existing !== null ? itemToForm(existing) : { date: defaultDate, startTime: '', endTime: '', title: '', place: '', memo: '', coords: null },
  )
  const [errors, setErrors] = useState<ScheduleFormErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copying, setCopying] = useState(false)

  const set = <K extends keyof ScheduleForm>(key: K, value: ScheduleForm[K]): void => setForm((f) => ({ ...f, [key]: value }))
  const backToDay = (date: string): void => {
    void navigate(`/trips/${trip.id}/schedule?day=${date}`, { replace: true })
  }
  const back = useBack(`/trips/${trip.id}/schedule?day=${existing?.date ?? defaultDate}`)

  function check(): boolean {
    const found = validateScheduleForm(form)
    setErrors(found)
    setSaveError(null)
    return Object.keys(found).length === 0
  }

  /** 저장하고, 고른 날이 있으면 그날마다 복사본도 넣는다(D-79) */
  async function persist(copyDates: readonly string[]): Promise<void> {
    setBusy(true)
    try {
      // 순서는 저장 함수가 정한다 — 날짜·시작 시간이 바뀌면 그날 시간 순서 자리로 (D-55)
      const item = formToItem(form, { id: existing?.id ?? crypto.randomUUID(), tripId: trip.id, order: existing?.order ?? 0 }, existing ?? undefined)
      const placed = await saveScheduleItemWithCopies(await openTripCountDB(), item, existing, copyDates)
      if (placed.length > 0) showToast(copiedToast(placed))
      backToDay(item.date)
    } catch (e) {
      setCopying(false)
      setSaveError(errorMessage(e))
      setBusy(false)
    }
  }

  async function save(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    if (check()) await persist([])
  }

  const days = copyDays(trip, items, { id: existing?.id ?? '', date: form.date, title: form.title, place: form.place })

  async function remove(): Promise<void> {
    if (existing === null) return
    const ok = await askConfirm({ title: `'${existing.title}' 일정을 지울까요?`, message: '이 일정에 붙은 지출은 지워지지 않고 미배정으로 돌아가요.', confirmLabel: '지우기' })
    if (!ok) return
    setBusy(true)
    try {
      await deleteScheduleItem(await openTripCountDB(), existing)
      backToDay(existing.date)
    } catch (e) {
      setSaveError(errorMessage(e))
      setBusy(false)
    }
  }

  const minDate = trip.prepStartDate ?? trip.startDate
  const mapUrl = placeSearchUrl({ place: form.place, ...(form.coords ?? {}) })
  const described = (key: keyof ScheduleForm): { 'aria-invalid'?: true; 'aria-describedby'?: string } =>
    errors[key] === undefined ? {} : { 'aria-invalid': true, 'aria-describedby': `err-${key}` }

  return (
    <form className="screen-fill" onSubmit={(e) => void save(e)} noValidate>
      <div className="hero hero-entry">
        <header className="hero-bar">
          <button type="button" className="icon-button" aria-label="뒤로" onClick={back}>
            <Icon name="back" />
          </button>
          <h1 className="screen-title">{existing === null ? '일정 추가' : '일정 편집'}</h1>
          <span className="icon-button-spacer" />
        </header>
      </div>

      <main className="screen-body form">
        <label className="field">
          <span className="field-label">일정 이름</span>
          <input
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder="점심 · 도톤보리"
            maxLength={60}
            autoFocus={existing === null}
            {...described('title')}
          />
          <FieldError id="err-title" text={errors.title} />
        </label>

        <label className="field">
          <span className="field-label">날짜</span>
          <input
            type="date"
            value={form.date}
            min={minDate}
            max={trip.endDate}
            onChange={(e) => set('date', e.target.value)}
            {...described('date')}
          />
          <FieldError id="err-date" text={errors.date} />
        </label>

        <div className="field-row">
          <label className="field">
            <span className="field-label">시작</span>
            <input type="time" value={form.startTime} onChange={(e) => set('startTime', e.target.value)} {...described('startTime')} />
            <FieldError id="err-startTime" text={errors.startTime} />
          </label>
          <label className="field">
            <span className="field-label">끝</span>
            <input type="time" value={form.endTime} onChange={(e) => set('endTime', e.target.value)} {...described('endTime')} />
            <FieldError id="err-endTime" text={errors.endTime} />
          </label>
        </div>
        <p className="field-hint">시간을 넣어 두면 나중에 그 시간대 영수증이 이 일정에 모여요.</p>

        <label className="field">
          <span className="field-label">장소 (선택)</span>
          <input value={form.place} onChange={(e) => set('place', e.target.value)} placeholder="오사카성" maxLength={100} />
        </label>
        {mapUrl !== null && (
          <a href={mapUrl} target="_blank" rel="noopener noreferrer" className="route-chip">
            <Icon name="map" size={16} /> 지도에서 보기
          </a>
        )}

        <LocationField
          query={form.place.trim() !== '' ? form.place : form.title}
          countries={trip.countries}
          coords={form.coords}
          onChange={(p) => set('coords', p)}
          fallbackView={countryView(trip.countries)}
        />

        <label className="field">
          <span className="field-label">메모 (선택)</span>
          <textarea value={form.memo} onChange={(e) => set('memo', e.target.value)} rows={3} maxLength={500} />
        </label>

        {days.length > 0 && (
          <button type="button" className="secondary-button copy-days-button" disabled={busy} onClick={() => check() && setCopying(true)}>
            다른 날에도 넣기
          </button>
        )}
        {copying && (
          <CopyDaysDialog
            days={days}
            initial={defaultCopyDates(days, form.date)}
            busy={busy}
            onCancel={() => setCopying(false)}
            onConfirm={(dates) => void persist(dates)}
          />
        )}

        {saveError !== null && (
          <div className="notice" role="alert">
            저장하지 못했어요. {saveError}
          </div>
        )}

        {existing !== null && (
          <button type="button" className="danger-button" onClick={() => void remove()} disabled={busy}>
            일정 지우기
          </button>
        )}
      </main>

      <footer className="screen-footer">
        <button type="submit" className="primary-button" disabled={busy}>
          저장
        </button>
      </footer>
    </form>
  )
}

export default function ScheduleFormScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const { itemId } = useParams()
  const [params] = useSearchParams()
  const [state] = useLoad((db) => listScheduleItems(db, trip.id), [trip.id, itemId])

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <LoadError error={state.error} />

  const existing = itemId === undefined ? null : (state.data.find((i) => i.id === itemId) ?? null)
  if (itemId !== undefined && existing === null) {
    return (
      <main className="screen-body">
        <p>일정을 찾지 못했어요. 지워졌을 수 있어요.</p>
      </main>
    )
  }
  const asked = params.get('date')
  return <Editor key={itemId ?? 'new'} existing={existing} defaultDate={asked ?? trip.startDate ?? ''} items={state.data} />
}
