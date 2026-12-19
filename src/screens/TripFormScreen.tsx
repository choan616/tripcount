// S2 여행 만들기·편집 — 이름, 기간, 준비 시작일, 나라·기본 통화, 예산, 동행자. 편집 화면에서 여행을 지울 수 있다 (F-01)
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { openTripCountDB } from '../db/index.ts'
import type { Trip } from '../db/schema.ts'
import { deleteTripCascade, travelersInUse } from '../db/trips.ts'
import { COUNTRIES, CURRENCIES, countryByCode } from '../trip/countries.ts'
import { heroArtClass } from '../trip/theme.ts'
import {
  emptyTripForm,
  formToTrip,
  removedTravelerIds,
  tripToForm,
  validateTripForm,
  type TripForm,
  type TripFormErrors,
} from '../trip/form.ts'
import { askConfirm } from '../ui/confirm.ts'
import { Icon } from '../ui/icons.tsx'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { useBack } from '../ui/useBack.ts'
import { useLoad } from '../ui/useLoad.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'
import ShareSection from './ShareSection.tsx'

const newId = (): string => crypto.randomUUID()
const OTHER = '__other'

function nowLocal(): string {
  const d = new Date()
  const pad = (v: number): string => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function FieldError({ id, text }: { id: string; text: string | undefined }): React.JSX.Element | null {
  return text === undefined ? null : (
    <p id={id} className="field-error" role="alert">
      {text}
    </p>
  )
}

function Editor({ existing }: { existing: Trip | null }): React.JSX.Element {
  const navigate = useNavigate()
  const back = useBack(existing === null ? '/' : `/trips/${existing.id}`)
  const [form, setForm] = useState<TripForm>(() => (existing === null ? emptyTripForm(newId) : tripToForm(existing)))
  const [errors, setErrors] = useState<TripFormErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // 통화를 손으로 고르기 전까지는 나라를 바꾸면 통화가 따라간다
  const [currencyTouched, setCurrencyTouched] = useState(existing !== null)
  const [otherCountry, setOtherCountry] = useState(form.country !== '' && countryByCode(form.country) === undefined)

  const set = <K extends keyof TripForm>(key: K, value: TripForm[K]): void => setForm((f) => ({ ...f, [key]: value }))

  function pickCountry(value: string): void {
    if (value === OTHER) {
      setOtherCountry(true)
      set('country', '')
      return
    }
    setOtherCountry(false)
    const country = countryByCode(value)
    setForm((f) => ({
      ...f,
      country: value,
      baseCurrency: !currencyTouched && country !== undefined ? country.currency : f.baseCurrency,
    }))
  }

  async function save(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    const found = validateTripForm(form)
    setErrors(found)
    setSaveError(null)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      const db = await openTripCountDB()
      if (existing !== null) {
        const removed = removedTravelerIds(existing.travelers, form.travelers)
        const inUse = await travelersInUse(db, existing.id, removed)
        if (inUse.length > 0) {
          const names = existing.travelers.filter((t) => inUse.includes(t.id)).map((t) => t.name)
          setErrors({ travelers: `${names.join(', ')} 님은 지출에 들어가 있어 뺄 수 없어요` })
          return
        }
      }
      const trip = formToTrip(form, { id: existing?.id ?? newId(), createdAt: nowLocal() }, existing ?? undefined)
      await db.put('trips', trip)
      if (existing === null) navigate(`/trips/${trip.id}`, { replace: true })
      else back()
    } catch (e) {
      setSaveError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove(): Promise<void> {
    if (existing === null) return
    const ok = await askConfirm({
      title: `'${existing.name}' 여행을 지울까요?`,
      message: '일정과 지출, 영수증이 모두 지워지고 되돌릴 수 없어요. 동행자와 공유 중이면 이 기기에서만 지워지고 동행자 기록은 남아요.',
      confirmLabel: '지우기',
    })
    if (!ok) return
    setBusy(true)
    try {
      await deleteTripCascade(await openTripCountDB(), existing.id)
      navigate('/', { replace: true })
    } catch (e) {
      setSaveError(errorMessage(e))
      setBusy(false)
    }
  }

  const currencies = CURRENCIES.includes(form.baseCurrency) || form.baseCurrency === '' ? CURRENCIES : [...CURRENCIES, form.baseCurrency]
  const described = (key: keyof TripForm): { 'aria-invalid'?: true; 'aria-describedby'?: string } =>
    errors[key] === undefined ? {} : { 'aria-invalid': true, 'aria-describedby': `err-${key}` }

  return (
    <form className="screen" onSubmit={(e) => void save(e)} noValidate>
      <PinnedHero className={`hero hero-entry ${existing === null ? '' : heroArtClass(existing)}`.trim()}>
        <header className="hero-bar">
          <button type="button" className="icon-button" aria-label="뒤로" onClick={back}>
            <Icon name="back" />
          </button>
          <h1 className="screen-title">{existing === null ? '새 여행' : '여행 편집'}</h1>
          <span className="icon-button-spacer" />
        </header>
      </PinnedHero>

      <main className="screen-body form">
        <label className="field">
          <span className="field-label">여행 이름</span>
          <input
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="오사카 4일"
            maxLength={40}
            autoFocus={existing === null}
            {...described('name')}
          />
          <FieldError id="err-name" text={errors.name} />
        </label>

        <div className="field-row">
          <label className="field">
            <span className="field-label">출발일</span>
            <input type="date" value={form.startDate} onChange={(e) => set('startDate', e.target.value)} {...described('startDate')} />
            <FieldError id="err-startDate" text={errors.startDate} />
          </label>
          <label className="field">
            <span className="field-label">귀국일</span>
            <input
              type="date"
              value={form.endDate}
              min={form.startDate || undefined}
              onChange={(e) => set('endDate', e.target.value)}
              {...described('endDate')}
            />
            <FieldError id="err-endDate" text={errors.endDate} />
          </label>
        </div>
        <p className="field-hint">날짜를 비워 두면 계획 중인 여행으로 저장돼요.</p>

        <label className="field">
          <span className="field-label">준비 시작일 (선택)</span>
          <input
            type="date"
            value={form.prepStartDate}
            max={form.startDate || undefined}
            disabled={form.startDate === ''}
            onChange={(e) => set('prepStartDate', e.target.value)}
            {...described('prepStartDate')}
          />
          <span className="field-hint">항공권·숙소처럼 출발 전에 쓴 돈을 이날부터 '준비'로 모아요.</span>
          <FieldError id="err-prepStartDate" text={errors.prepStartDate} />
        </label>

        <div className="field-row">
          <label className="field">
            <span className="field-label">나라</span>
            <select value={otherCountry ? OTHER : form.country} onChange={(e) => pickCountry(e.target.value)} {...described('country')}>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
              <option value={OTHER}>기타 (코드 입력)</option>
            </select>
            {otherCountry && (
              <input
                className="field-extra"
                value={form.country}
                onChange={(e) => set('country', e.target.value.toUpperCase().slice(0, 2))}
                placeholder="나라 코드 2자 (예: NZ)"
                aria-label="나라 코드"
              />
            )}
            <FieldError id="err-country" text={errors.country} />
          </label>
          <label className="field">
            <span className="field-label">현지 통화</span>
            <select
              value={form.baseCurrency}
              onChange={(e) => {
                setCurrencyTouched(true)
                set('baseCurrency', e.target.value)
              }}
              {...described('baseCurrency')}
            >
              {currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            <FieldError id="err-baseCurrency" text={errors.baseCurrency} />
          </label>
        </div>

        <label className="field">
          <span className="field-label">예산 (원, 선택)</span>
          <input
            inputMode="numeric"
            className="num"
            value={form.budget}
            onChange={(e) => set('budget', e.target.value)}
            placeholder="800,000"
            {...described('budget')}
          />
          <FieldError id="err-budget" text={errors.budget} />
        </label>

        <fieldset className="field">
          <legend className="field-label">함께 가는 사람</legend>
          {form.travelers.map((traveler, i) => (
            <div key={traveler.id} className="traveler-row">
              <input
                value={traveler.name}
                aria-label={`${i + 1}번째 사람 이름`}
                maxLength={20}
                onChange={(e) =>
                  set(
                    'travelers',
                    form.travelers.map((t) => (t.id === traveler.id ? { ...t, name: e.target.value } : t)),
                  )
                }
              />
              {form.travelers.length > 1 && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`${traveler.name || `${i + 1}번째 사람`} 빼기`}
                  onClick={() => set('travelers', form.travelers.filter((t) => t.id !== traveler.id))}
                >
                  <Icon name="trash" size={20} />
                </button>
              )}
            </div>
          ))}
          <button type="button" className="text-button" onClick={() => set('travelers', [...form.travelers, { id: newId(), name: '' }])}>
            <Icon name="plus" size={18} /> 사람 추가
          </button>
          <FieldError id="err-travelers" text={errors.travelers} />
          {form.travelers.length > 1 && (
            <label className="check-row">
              <input type="checkbox" checked={form.settlement} onChange={(e) => set('settlement', e.target.checked)} />
              <span>
                동행자끼리 정산하기 <span className="sub">끄면 정산 탭과 낸 사람·나눌 사람 입력이 숨어요</span>
              </span>
            </label>
          )}
        </fieldset>

        {saveError !== null && (
          <div className="notice" role="alert">
            저장하지 못했어요. {saveError}
          </div>
        )}

        {existing !== null && <ShareSection tripId={existing.id} />}

        {existing !== null && (
          <button type="button" className="danger-button" onClick={() => void remove()} disabled={busy}>
            여행 지우기
          </button>
        )}
      </main>

      <footer className="screen-footer">
        <button type="submit" className="primary-button" disabled={busy}>
          {existing === null ? '여행 만들기' : '저장'}
        </button>
      </footer>
    </form>
  )
}

export default function TripFormScreen(): React.JSX.Element {
  const { tripId } = useParams()
  const [state] = useLoad(async (db) => (tripId === undefined ? null : ((await db.get('trips', tripId)) ?? 'missing')), [tripId])

  if (state.status === 'error') return <LoadError error={state.error} />
  if (state.status === 'loading') return <Loading />
  if (state.data === 'missing') {
    return (
      <div className="screen-body">
        <p>여행을 찾지 못했어요.</p>
        <Link to="/">여행 목록으로</Link>
      </div>
    )
  }
  return <Editor key={tripId ?? 'new'} existing={state.data} />
}
