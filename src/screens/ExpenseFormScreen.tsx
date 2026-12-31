// S6 지출 입력·편집 — 금액·통화, 분류 칩, 결제수단, 날짜·시간, 일정, 단계, 낸 사람·나눌 사람, 환율 또는 명세서 원화, 면세(일본), 영수증 사진 (F-05·06·09·12·23·31)
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { listCategories } from '../db/categories.ts'
import { deleteExpense } from '../db/expenses.ts'
import { openTripCountDB } from '../db/index.ts'
import type { Category, Expense, ExpensePhase, Receipt, ScheduleItem, Trip } from '../db/schema.ts'
import { listScheduleItems } from '../db/trips.ts'
import { convertMinor } from '../expense/convert.ts'
import {
  expenseSavedText,
  expenseToForm,
  formatRate,
  formToExpense,
  matchScheduleItem,
  parseRateInput,
  validateExpenseForm,
  type ExpenseForm,
  type ExpenseFormErrors,
} from '../expense/form.ts'
import { PHASE_LABEL, phaseFor } from '../expense/phase.ts'
import { compressForStorage } from '../ocr/engine.ts'
import { currencySymbol, formatMoney, parseMoneyInput, supportedCurrencies } from '../money.ts'
import type { RateProvider } from '../rates/providers.ts'
import { getRate, loadRateProvider, saveManualRate, type FoundRate } from '../rates/rates.ts'
import { saveExpenseWithPhoto, type PhotoChange } from '../receipt/attach.ts'
import { dayTabs } from '../schedule/days.ts'
import { formatMonthDay, todayIso } from '../trip/dates.ts'
import { heroArtClass } from '../trip/theme.ts'
import AmountField from '../ui/AmountField.tsx'
import { askConfirm } from '../ui/confirm.ts'
import { Icon } from '../ui/icons.tsx'
import PhotoViewer from '../ui/PhotoViewer.tsx'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { showToast } from '../ui/toast.ts'
import TimeField from '../ui/TimeField.tsx'
import { BottomSheet } from '../ui/BottomSheet.tsx'
import { useBack } from '../ui/useBack.ts'
import { useLoad } from '../ui/useLoad.ts'
import { TallHero } from '../ui/stickyHero.tsx'
import { useTrip } from './TripShell.tsx'
import { settlementOn } from '../settle/settle.ts'
import { usesTaxFree } from '../expense/taxFree.ts'
import { TaxFreeFields } from './TaxFreeFields.tsx'

type RateState = { status: 'idle' } | { status: 'loading' } | { status: 'found'; found: FoundRate } | { status: 'missing' }

function FieldError({ id, text }: { id: string; text: string | undefined }): React.JSX.Element | null {
  return text === undefined ? null : (
    <p id={id} className="field-error" role="alert">
      {text}
    </p>
  )
}

function nowClock(now: Date = new Date()): string {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

function newForm(trip: Trip, items: readonly ScheduleItem[], date: string): ExpenseForm {
  const time = nowClock()
  return {
    amount: '',
    currency: trip.baseCurrency,
    categoryId: '',
    paymentMethod: 'cash',
    date,
    time,
    scheduleItemId: matchScheduleItem(items, date, time),
    phase: phaseFor(trip, date),
    phaseAuto: true,
    paidBy: trip.travelers[0]?.id ?? '',
    splitAmong: trip.travelers.map((t) => t.id),
    excludeFromSettlement: false,
    merchant: '',
    memo: '',
    rate: '',
    amountHome: '',
    taxFree: null,
  }
}

/** 저장 뒤 돌아갈 S3 칩. 일정에 붙었으면 일정 날짜, 아니면 지출 날짜가 드는 칩 */
function dayKeyFor(trip: Trip, items: readonly ScheduleItem[], expense: Expense): string {
  const date = items.find((i) => i.id === expense.scheduleItemId)?.date ?? expense.spentAt.slice(0, 10)
  return dayTabs(trip, items).find((t) => t.dates.includes(date))?.key ?? 'outside'
}

/** 세부 입력에 있는 칸. 이 칸에 오류가 나면 접힌 시트를 펼쳐 보인다 */
const DETAIL_FIELDS: readonly (keyof ExpenseForm)[] = ['rate', 'amountHome', 'date', 'time', 'paidBy', 'splitAmong']

function Editor({
  trip,
  items,
  categories,
  existing,
  receipt,
  defaultDate,
  provider,
  variant,
  onClose,
}: {
  trip: Trip
  items: ScheduleItem[]
  categories: Category[]
  existing: Expense | null
  receipt: Receipt | null
  defaultDate: string
  provider: RateProvider
  /** screen: 화면 가득(편집·주소로 연 새 지출), sheet: + 메뉴 '직접 입력'의 두 단계 시트 (D-95) */
  variant: 'screen' | 'sheet'
  onClose?: (() => void) | undefined
}): React.JSX.Element {
  const navigate = useNavigate()
  const home = trip.homeCurrency
  const [form, setForm] = useState<ExpenseForm>(() => (existing !== null ? expenseToForm(existing, home) : newForm(trip, items, defaultDate)))
  // 사용자가 일정·환율을 직접 고르기 전까지는 날짜·시간·통화를 따라 다시 채운다
  const [scheduleAuto, setScheduleAuto] = useState(existing === null)
  const [rateTyped, setRateTyped] = useState(existing !== null && form.rate !== '')
  const [rateState, setRateState] = useState<RateState>({ status: 'idle' })
  const [errors, setErrors] = useState<ExpenseFormErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // 영수증 사진: 붙어 있던 것을 그대로 두거나, 새 파일로 바꾸거나, 뗀다
  const [photo, setPhoto] = useState<{ kind: 'keep' } | { kind: 'replace'; file: File } | { kind: 'remove' }>({ kind: 'keep' })
  const photoBlob = photo.kind === 'replace' ? photo.file : photo.kind === 'keep' ? (receipt?.image ?? null) : null
  const remotePhoto = receipt === null && photo.kind === 'keep' ? (existing?.receiptPhoto ?? null) : null
  const [viewing, setViewing] = useState(false)
  const photoUrl = useMemo(() => (photoBlob === null ? null : URL.createObjectURL(photoBlob)), [photoBlob])
  useEffect(() => () => {
    if (photoUrl !== null) URL.revokeObjectURL(photoUrl)
  }, [photoUrl])
  const goBack = useBack(`/trips/${trip.id}/schedule`)
  const back = onClose ?? goBack
  // 시트는 기본 입력(금액·분류·결제)만 낮게 보이다가 펼치면 세부 입력까지 보인다
  const [expanded, setExpanded] = useState(false)

  const foreign = form.currency !== home

  useEffect(() => {
    if (!foreign || form.date === '') {
      setRateState({ status: 'idle' })
      return
    }
    let alive = true
    setRateState({ status: 'loading' })
    openTripCountDB()
      .then((db) => getRate(db, form.date, form.currency, home, { provider, today: todayIso(), online: navigator.onLine }))
      .then((found) => {
        if (!alive) return
        setRateState(found === null ? { status: 'missing' } : { status: 'found', found })
        if (found !== null && !rateTyped) setForm((f) => ({ ...f, rate: String(Number(found.rate.toPrecision(6))) }))
      })
      .catch(() => {
        if (alive) setRateState({ status: 'missing' })
      })
    return () => {
      alive = false
    }
    // rateTyped 가 바뀌어도 다시 부르지 않는다 — 친 값을 덮지 않는 조건으로만 쓴다
  }, [foreign, form.currency, form.date, home, provider])

  function update(patch: Partial<ExpenseForm>): void {
    setForm((f) => {
      const next = { ...f, ...patch }
      if (next.phaseAuto && patch.date !== undefined) next.phase = phaseFor(trip, next.date)
      if (scheduleAuto && (patch.date !== undefined || patch.time !== undefined)) next.scheduleItemId = matchScheduleItem(items, next.date, next.time)
      return next
    })
  }

  function toggleSplit(id: string): void {
    setForm((f) => ({ ...f, splitAmong: f.splitAmong.includes(id) ? f.splitAmong.filter((x) => x !== id) : [...f.splitAmong, id] }))
  }

  async function save(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    const found = validateExpenseForm(form, home, trip.travelers)
    setErrors(found)
    setSaveError(null)
    if (Object.keys(found).length > 0) {
      if (DETAIL_FIELDS.some((k) => found[k] !== undefined)) setExpanded(true)
      return
    }
    setBusy(true)
    try {
      const db = await openTripCountDB()
      const expense = formToExpense(form, { id: existing?.id ?? crypto.randomUUID(), tripId: trip.id, homeCurrency: home, now: `${todayIso()}T${nowClock()}` }, existing ?? undefined)
      // 사용자가 친 현금 환율은 그날 값으로 남겨 같은 날 다음 지출이 다시 쓰게 한다
      const typed = parseRateInput(form.rate)
      if (foreign && form.paymentMethod === 'cash' && rateTyped && typed !== null) await saveManualRate(db, form.date, form.currency, home, typed)
      const change: PhotoChange = photo.kind === 'replace' ? { kind: 'replace', image: await compressForStorage(photo.file, 2000) } : photo
      await saveExpenseWithPhoto(db, expense, change, { now: `${todayIso()}T${nowClock()}` })
      showToast(expenseSavedText(expense, categories.find((c) => c.id === expense.categoryId)?.name))
      void navigate(`/trips/${trip.id}/schedule?day=${dayKeyFor(trip, items, expense)}`, { replace: true })
    } catch (e) {
      setSaveError(errorMessage(e))
      setBusy(false)
    }
  }

  async function remove(): Promise<void> {
    if (existing === null) return
    const ok = await askConfirm({ title: '이 지출을 지울까요?', message: '붙은 영수증 사진도 함께 지워져요.', confirmLabel: '지우기' })
    if (!ok) return
    setBusy(true)
    try {
      await deleteExpense(await openTripCountDB(), existing.id)
      void navigate(`/trips/${trip.id}/schedule?day=${dayKeyFor(trip, items, existing)}`, { replace: true })
    } catch (e) {
      setSaveError(errorMessage(e))
      setBusy(false)
    }
  }

  const amount = parseMoneyInput(form.amount, form.currency)
  const rate = parseRateInput(form.rate)
  const fetched = rateState.status === 'found' ? rateState.found : null
  // 현금은 친(또는 받은) 환율로, 카드는 받은 환율로 대략의 원화를 보여 준다. 카드는 저장하지 않는다
  const shownRate = form.paymentMethod === 'cash' ? rate : (fetched?.rate ?? null)
  const approx = foreign && amount !== null && amount > 0 && shownRate !== null ? convertMinor(amount, form.currency, home, shownRate) : null
  const currencies = supportedCurrencies([trip.baseCurrency, home, form.currency])
  const dayItems = items.filter((i) => i.date === form.date)
  const linkedElsewhere = form.scheduleItemId !== '' && !dayItems.some((i) => i.id === form.scheduleItemId)
  const scheduleChoices = linkedElsewhere ? [...dayItems, ...items.filter((i) => i.id === form.scheduleItemId)] : dayItems
  const share = amount !== null && form.splitAmong.length > 0 ? Math.floor(amount / form.splitAmong.length) : null
  const described = (key: keyof ExpenseForm): { 'aria-invalid'?: true; 'aria-describedby'?: string } =>
    errors[key] === undefined ? {} : { 'aria-invalid': true, 'aria-describedby': `err-${key}` }

  const title = existing === null ? '지출 등록' : '지출 편집'
  const amountBlock = (
    <div className="amount-block">
      <label htmlFor="amount" className="field-label">
        금액
      </label>
      <div className="amount-row">
        <select
          className="currency-select"
          aria-label="통화"
          value={form.currency}
          onChange={(e) => {
            setRateTyped(false)
            update({ currency: e.target.value, rate: '', amountHome: '' })
          }}
        >
          {currencies.map((c) => (
            <option key={c} value={c}>
              {c} {currencySymbol(c).trim()}
            </option>
          ))}
        </select>
        <AmountField
          id="amount"
          className="amount-input num"
          currency={form.currency}
          value={form.amount}
          onChange={(amount) => update({ amount })}
          placeholder="0"
          autoOpen={existing === null}
          {...described('amount')}
        />
      </div>
      <FieldError id="err-amount" text={errors.amount} />
      {foreign && (
        <div className="amount-approx num" aria-live="polite">
          {approx !== null && `≈ ${formatMoney(approx, home)}`}
          {fetched !== null &&
            ` · 1${form.currency} = ${formatRate(fetched.rate)}${home}` +
              (fetched.stale ? ` (${formatMonthDay(fetched.date)} 값, 연결되면 다시 받아요)` : fetched.source === 'manual' ? ' (직접 입력)' : '')}
          {rateState.status === 'loading' && '환율 받는 중…'}
          {rateState.status === 'missing' && '환율을 못 받았어요'}
        </div>
      )}
    </div>
  )
  // 기본 입력 — 분류와 결제 방법
  const basics = (
    <>
    <div role="group" aria-labelledby="cat-label" className="entry-section">
      <div id="cat-label" className="field-label">
        분류
      </div>
      <div className="choice-chips">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className="choice-chip"
            aria-pressed={form.categoryId === c.id}
            onClick={() => update({ categoryId: c.id })}
          >
            <span className="chip-dot" style={{ background: c.color }} aria-hidden="true" />
            {c.name}
          </button>
        ))}
      </div>
      <FieldError id="err-categoryId" text={errors.categoryId} />
    </div>

    <div className="entry-row">
      <span className="entry-label" id="pay-label">
        결제
      </span>
      <div role="radiogroup" aria-labelledby="pay-label" className="segmented">
        {(['cash', 'card'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={form.paymentMethod === m} onClick={() => update({ paymentMethod: m })}>
            {m === 'cash' ? '현금' : '카드'}
          </button>
        ))}
      </div>
    </div>
    </>
  )
  // 세부 입력 — 환율·원화, 날짜·시간, 일정, 단계, 낸 사람·나눌 사람, 가게, 메모, 사진
  const details = (
    <>
    {foreign && form.paymentMethod === 'cash' && (
      <label className="entry-row">
        <span className="entry-label">환율 (1{form.currency})</span>
        <input
          className="entry-input num"
          inputMode="decimal"
          value={form.rate}
          onChange={(e) => {
            setRateTyped(true)
            update({ rate: e.target.value })
          }}
          placeholder={`${home} 금액`}
          {...described('rate')}
        />
      </label>
    )}
    {foreign && form.paymentMethod === 'cash' && (
      <p className="entry-hint">
        {form.rate.trim() === '' ? '환율을 비워 두면 원화 미확정으로 저장돼요.' : '받은 환율을 고쳐 적으면 그날 값으로 남겨요.'}
      </p>
    )}
    <FieldError id="err-rate" text={errors.rate} />

    {foreign && form.paymentMethod === 'card' && (
      <label className="entry-row">
        <span className="entry-label">원화 (명세서)</span>
        <AmountField
          className="entry-input num"
          currency={home}
          value={form.amountHome}
          onChange={(amountHome) => update({ amountHome })}
          placeholder="나중에 적어도 돼요"
          {...described('amountHome')}
        />
      </label>
    )}
    {foreign && form.paymentMethod === 'card' && form.amountHome.trim() === '' && (
      <p className="entry-hint">카드는 명세서의 원화를 적을 때까지 원화 미확정으로 보여요.</p>
    )}
    <FieldError id="err-amountHome" text={errors.amountHome} />

    <div className="entry-row">
      <span className="entry-label">날짜·시간</span>
      <span className="entry-pair">
        <input
          type="date"
          className="entry-input num"
          aria-label="날짜"
          value={form.date}
          onChange={(e) => update({ date: e.target.value })}
          {...described('date')}
        />
        {/* 시간은 일정 편집·영수증 확인과 같은 앱 안 휠로 고른다 (D-109) */}
        <TimeField className="entry-input" aria-label="시간" label="시간" value={form.time} fallback={nowClock()} onChange={(time) => update({ time })} {...described('time')} />
      </span>
    </div>
    <FieldError id="err-date" text={errors.date} />
    <FieldError id="err-time" text={errors.time} />

    <label className="entry-row">
      <span className="entry-label">
        일정 {scheduleAuto && form.scheduleItemId !== '' && <span className="auto-tag">자동</span>}
      </span>
      <select
        className="entry-input"
        value={form.scheduleItemId}
        onChange={(e) => {
          setScheduleAuto(false)
          update({ scheduleItemId: e.target.value })
        }}
      >
        <option value="">미배정</option>
        {scheduleChoices.map((i) => (
          <option key={i.id} value={i.id}>
            {i.date !== form.date ? `${formatMonthDay(i.date)} ` : ''}
            {i.startTime !== undefined ? `${i.startTime} ` : ''}
            {i.title}
          </option>
        ))}
      </select>
    </label>

    <label className="entry-row">
      <span className="entry-label">단계</span>
      <select
        className="entry-input"
        value={form.phase}
        onChange={(e) => update({ phase: e.target.value as ExpensePhase, phaseAuto: false })}
      >
        {(Object.keys(PHASE_LABEL) as ExpensePhase[]).map((p) => (
          <option key={p} value={p}>
            {PHASE_LABEL[p]}
          </option>
        ))}
      </select>
    </label>

    {settlementOn(trip) && (
      <>
        <label className="entry-row">
          <span className="entry-label">낸 사람</span>
          <select className="entry-input" value={form.paidBy} onChange={(e) => update({ paidBy: e.target.value })} {...described('paidBy')}>
            {trip.travelers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={form.excludeFromSettlement} onChange={(e) => update({ excludeFromSettlement: e.target.checked })} />
          <span>
            정산에서 빼기 <span className="sub">결산에는 남아요</span>
          </span>
        </label>
        {!form.excludeFromSettlement && (
        <div role="group" aria-labelledby="split-label" className="entry-section">
          <div id="split-label" className="field-label">
            나눌 사람{' '}
            {share !== null && form.splitAmong.length > 1 && (
              <span className="num sub">
                {form.splitAmong.length}명 균등 · {formatMoney(share, form.currency)}씩
              </span>
            )}
          </div>
          <div className="choice-chips">
            {trip.travelers.map((t) => (
              <button key={t.id} type="button" className="choice-chip" aria-pressed={form.splitAmong.includes(t.id)} onClick={() => toggleSplit(t.id)}>
                {t.name}
              </button>
            ))}
          </div>
          <FieldError id="err-splitAmong" text={errors.splitAmong} />
        </div>
        )}
      </>
    )}

    <label className="entry-row">
      <span className="entry-label">가게</span>
      <input className="entry-input" value={form.merchant} onChange={(e) => update({ merchant: e.target.value })} placeholder="이치란 도톤보리점" maxLength={60} />
    </label>
    <label className="entry-row">
      <span className="entry-label">메모</span>
      <input className="entry-input" value={form.memo} onChange={(e) => update({ memo: e.target.value })} placeholder="예: 난카이 라피트" maxLength={200} />
    </label>

    {(usesTaxFree(trip) || form.taxFree !== null) && (
      <TaxFreeFields value={form.taxFree} travelers={trip.travelers} defaultPassport={form.paidBy} onChange={(taxFree) => update({ taxFree })} />
    )}

    <div className="entry-row photo-row">
      <span className="entry-label">영수증</span>
      {photoUrl !== null ? (
        // 새 탭 대신 앱 안에서 화면 가득 본다
        <button type="button" className="photo-thumb" aria-label="영수증 사진 크게 보기" onClick={() => setViewing(true)}>
          <img src={photoUrl} alt="붙인 영수증 사진" />
        </button>
      ) : remotePhoto !== null ? (
        // 동행자가 올린 사진. 이 기기에는 사진이 없어 드라이브에서 연다 (D-61)
        <a href={remotePhoto.url} target="_blank" rel="noreferrer" className="text-button strong">
          드라이브에서 사진 보기
        </a>
      ) : (
        <span className="entry-hint">사진 없음</span>
      )}
      <label className="text-button">
        {photoUrl === null ? '사진 붙이기' : '바꾸기'}
        <input
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file !== undefined) setPhoto({ kind: 'replace', file })
          }}
        />
      </label>
      {photoUrl !== null && (
        <button type="button" className="text-button" onClick={() => setPhoto(receipt === null ? { kind: 'keep' } : { kind: 'remove' })}>
          떼기
        </button>
      )}
    </div>

    {viewing && photoUrl !== null && <PhotoViewer src={photoUrl} alt="영수증 사진" onClose={() => setViewing(false)} />}

    {existing?.needsReview === true && <div className="notice">영수증에서 읽은 값이에요. 금액과 날짜를 확인하고 저장하면 확인 필요 표시가 사라져요.</div>}
    </>
  )
  const tail = (
    <>
    {saveError !== null && (
      <div className="notice" role="alert">
        저장하지 못했어요. {saveError}
      </div>
    )}

    {existing !== null && (
      <button type="button" className="danger-button" onClick={() => void remove()} disabled={busy}>
        지출 지우기
      </button>
    )}
    </>
  )

  if (variant === 'sheet') {
    return (
      <BottomSheet label={title} expanded={expanded} onExpandedChange={setExpanded} onClose={back}>
        <form className="entry-sheet" onSubmit={(e) => void save(e)} noValidate>
          <header className="entry-sheet-head">
            <h1 className="entry-sheet-title">{title}</h1>
            <span className="screen-sub entry-sheet-trip">{trip.name}</span>
            <button type="button" className="icon-button" aria-label="닫기" onClick={back}>
              <Icon name="close" />
            </button>
          </header>
          <div className="entry-sheet-body">
            {amountBlock}
            <div className="entry-body entry-sheet-fields">
              {basics}
              {expanded ? (
                details
              ) : (
                <button type="button" className="sheet-more" aria-expanded={false} onClick={() => setExpanded(true)}>
                  <span className="sheet-more-text">
                    세부 입력
                    <span className="sub">날짜·일정·나눌 사람·가게·메모·사진</span>
                  </span>
                  <Icon name="up" size={18} />
                </button>
              )}
              {tail}
            </div>
          </div>
          <footer className="entry-sheet-foot">
            <button type="submit" className="primary-button" disabled={busy}>
              저장
            </button>
          </footer>
        </form>
      </BottomSheet>
    )
  }

  const bar = (
    <header className="hero-bar">
      <button type="button" className="icon-button" aria-label="닫기" onClick={back}>
        <Icon name="close" />
      </button>
      <h1 className="screen-title">{title}</h1>
      <span className="screen-sub hero-trip-name">{trip.name}</span>
    </header>
  )
  return (
    <form className="screen-fill" onSubmit={(e) => void save(e)} noValidate>
      <TallHero className={`hero hero-entry ${heroArtClass(trip)}`.trim()} artClass={heroArtClass(trip)} bar={bar}>
        {bar}
        {amountBlock}
      </TallHero>

      <main className="screen-body entry-body">
        {basics}
        {details}
        {tail}
      </main>

      <footer className="screen-footer">
        <button type="submit" className="primary-button" disabled={busy}>
          저장
        </button>
      </footer>
    </form>
  )
}

/** 지출을 읽어 입력 폼을 그린다. 화면(S6 주소)과 + 메뉴의 시트(D-95)가 함께 쓴다 */
export function ExpenseEntry({
  trip,
  expenseId,
  defaultDate,
  variant,
  onClose,
}: {
  trip: Trip
  expenseId?: string | undefined
  defaultDate: string
  variant: 'screen' | 'sheet'
  onClose?: (() => void) | undefined
}): React.JSX.Element | null {
  const [state] = useLoad(
    async (db) => ({
      items: await listScheduleItems(db, trip.id),
      categories: await listCategories(db),
      existing: expenseId === undefined ? undefined : await db.get('expenses', expenseId),
      receipt: expenseId === undefined ? undefined : (await db.getAllFromIndex('receipts', 'by-expense', expenseId))[0],
      provider: await loadRateProvider(db),
    }),
    [trip.id, expenseId],
  )

  // 시트는 읽는 동안 아무것도 그리지 않는다(금방 끝나고, 빈 시트가 올라왔다 다시 올라오면 어지럽다)
  if (state.status === 'loading') return variant === 'sheet' ? null : <Loading />
  if (state.status === 'error') return <LoadError error={state.error} />

  const existing = state.data.existing ?? null
  if (expenseId !== undefined && (existing === null || existing.tripId !== trip.id)) {
    return (
      <main className="screen-body">
        <p>지출을 찾지 못했어요. 지워졌을 수 있어요.</p>
      </main>
    )
  }
  return (
    <Editor
      key={expenseId ?? 'new'}
      trip={trip}
      items={state.data.items}
      categories={state.data.categories}
      existing={existing}
      receipt={state.data.receipt ?? null}
      defaultDate={defaultDate}
      provider={state.data.provider}
      variant={variant}
      onClose={onClose}
    />
  )
}

/** ?date= 가 날짜면 그 날, 아니면 오늘 */
export function entryDate(asked: string | null | undefined): string {
  return asked != null && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : todayIso()
}

export default function ExpenseFormScreen(): React.JSX.Element | null {
  const { trip } = useTrip()
  const { expenseId } = useParams()
  const [params] = useSearchParams()
  return <ExpenseEntry trip={trip} expenseId={expenseId} defaultDate={entryDate(params.get('date'))} variant="screen" />
}
