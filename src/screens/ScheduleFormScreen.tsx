// S4 일정 편집 — 날짜, 시작·종료 시간, 이름, 장소, 위치(좌표), 메모. 장소가 있으면 '지도에서 보기'로 구글 지도를 연다. 이 여행에서 쓴 위치를 불러올 수 있다 (F-03·27, v1-2, D-80)
import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { openTripCountDB } from '../db/index.ts'
import type { ScheduleItem } from '../db/schema.ts'
import { deleteScheduleItem, listScheduleItems, saveScheduleItem } from '../db/trips.ts'
import { countryView } from '../map/route.ts'
import { placeSearchUrl } from '../maps.ts'
import { knownPlaces } from '../schedule/copy.ts'
import { clearTime, formToItem, itemToForm, validateScheduleForm, type ScheduleForm, type ScheduleFormErrors } from '../schedule/form.ts'
import { heroArtClass } from '../trip/theme.ts'
import { askConfirm } from '../ui/confirm.ts'
import { Icon } from '../ui/icons.tsx'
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

function Editor({ existing, defaultDate, items }: { existing: ScheduleItem | null; defaultDate: string; items: readonly ScheduleItem[] }): React.JSX.Element {
  const { trip } = useTrip()
  const navigate = useNavigate()
  const [form, setForm] = useState<ScheduleForm>(() =>
    existing !== null ? itemToForm(existing) : { date: defaultDate, startTime: '', endTime: '', title: '', place: '', memo: '', coords: null },
  )
  const [errors, setErrors] = useState<ScheduleFormErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** 시간 지우기를 누른 횟수. 시간 칸의 key 로 써서 지울 때마다 칸을 새로 만든다 (D-89) */
  const [cleared, setCleared] = useState(0)

  const set = <K extends keyof ScheduleForm>(key: K, value: ScheduleForm[K]): void => setForm((f) => ({ ...f, [key]: value }))
  const backToDay = (date: string): void => {
    void navigate(`/trips/${trip.id}/schedule?day=${date}`, { replace: true })
  }
  const back = useBack(`/trips/${trip.id}/schedule?day=${existing?.date ?? defaultDate}`)

  async function save(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    const found = validateScheduleForm(form)
    setErrors(found)
    setSaveError(null)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      // 순서는 saveScheduleItem 이 정한다 — 날짜·시작 시간이 바뀌면 그날 시간 순서 자리로 (D-55)
      const item = formToItem(form, { id: existing?.id ?? crypto.randomUUID(), tripId: trip.id, order: existing?.order ?? 0 }, existing ?? undefined)
      await saveScheduleItem(await openTripCountDB(), item, existing)
      backToDay(item.date)
    } catch (e) {
      setSaveError(errorMessage(e))
      setBusy(false)
    }
  }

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
      <div className={`hero hero-entry ${heroArtClass(trip)}`.trim()}>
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
          {/* label 로 감싸지 않는다. ×가 label 안에 있으면 아이폰이 누르기를 시간 칸으로 넘겨 고르기 창이 뜬다.
              지우면 key 를 바꿔 칸을 새로 만든다 — 아이폰은 열린 시간 칸의 값을 비워도 화면에 옛 시간을 남긴다 (D-89) */}
          {(['startTime', 'endTime'] as const).map((key) => (
            <div className="field" key={key}>
              <label className="field-label" htmlFor={`schedule-${key}`}>
                {key === 'startTime' ? '시작' : '끝'}
              </label>
              <span className="time-input">
                <input
                  key={`${key}-${cleared}`}
                  id={`schedule-${key}`}
                  type="time"
                  value={form[key]}
                  onChange={(e) => set(key, e.target.value)}
                  {...described(key)}
                />
                {form[key] !== '' && (
                  <button
                    type="button"
                    className="time-clear"
                    aria-label={key === 'startTime' ? '시작 시간 지우기' : '끝 시간 지우기'}
                    onClick={() => {
                      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
                      setForm((f) => clearTime(f, key))
                      setCleared((n) => n + 1)
                    }}
                  >
                    <Icon name="close" size={18} />
                  </button>
                )}
              </span>
              <FieldError id={`err-${key}`} text={errors[key]} />
            </div>
          ))}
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
          known={knownPlaces(items, existing?.id ?? null, form.date)}
          // 위치만 옮긴다. 장소 칸이 비었을 때만 그곳 이름을 채우고, 일정 이름·시간은 건드리지 않는다 (D-80)
          onPickKnown={(k) => setForm((f) => ({ ...f, coords: k.coords, place: f.place.trim() === '' && k.place !== undefined ? k.place : f.place }))}
        />

        <label className="field">
          <span className="field-label">메모 (선택)</span>
          <textarea value={form.memo} onChange={(e) => set('memo', e.target.value)} rows={3} maxLength={500} />
        </label>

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
