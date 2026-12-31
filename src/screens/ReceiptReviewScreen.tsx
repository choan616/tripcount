// S7 영수증 일괄 확인 — 영수증마다 카드(읽는 중·확인 필요·확인됨·수기 입력), 저신뢰 필드 강조, 합계 후보 칩, 영역 지정, 면세 표시(일본), 모두 저장 (F-08·10·21·24·31)
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listCategories } from '../db/categories.ts'
import { openTripCountDB } from '../db/index.ts'
import type { Category, ScheduleItem } from '../db/schema.ts'
import { matchScheduleItem } from '../expense/form.ts'
import { phaseFor } from '../expense/phase.ts'
import { mentionsTaxFree, usesTaxFree } from '../expense/taxFree.ts'
import { currencySymbol, formatMoney, minorToInput, supportedCurrencies } from '../money.ts'
import { compressForStorage, recognizeRegion, type Region } from '../ocr/engine.ts'
import { ocrLangsFor, packForCountries } from '../ocr/locale/index.ts'
import { loadRateProvider } from '../rates/rates.ts'
import { addReceipts, batchScheduleItems, clearBatch, removeCard, updateCard, useBatch, type BatchCard } from '../receipt/batch.ts'
import { cardStatus, type CardStatus, type DraftField } from '../receipt/draft.ts'
import { readRegionValue, type RegionField, type RegionValue } from '../receipt/region.ts'
import { saveReceiptCard } from '../receipt/save.ts'
import { formatMonthDay, todayIso, weekdayKo } from '../trip/dates.ts'
import { heroArtClass } from '../trip/theme.ts'
import AmountField from '../ui/AmountField.tsx'
import { askConfirm } from '../ui/confirm.ts'
import { Icon } from '../ui/icons.tsx'
import { showToast } from '../ui/toast.ts'
import TimeField from '../ui/TimeField.tsx'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { useLoad } from '../ui/useLoad.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'
import RegionPicker from './RegionPicker.tsx'
import { TaxFreeFields } from './TaxFreeFields.tsx'
import { useTrip } from './TripShell.tsx'
import { FriendSay } from '../ui/Salad.tsx'

const STATUS_LABEL: Record<Exclude<CardStatus, 'reading'>, string> = { review: '확인 필요', ok: '확인됨', manual: '금액을 찾지 못했어요' }

/** 시간 칸이 비었을 때 휠이 서는 시각. 보통은 못 읽어도 사진 찍은 시각이 들어 있어 쓸 일이 드물다 */
const RECEIPT_TIME_FALLBACK = '12:00'

function nowStamp(): string {
  const d = new Date()
  return `${todayIso(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function confirm(card: BatchCard, ...fields: DraftField[]): DraftField[] {
  return [...new Set([...card.confirmed, ...fields])]
}

function ReceiptCard({
  card,
  categories,
  items,
  currencies,
  onRegion,
}: {
  card: BatchCard
  categories: Category[]
  items: readonly ScheduleItem[]
  currencies: string[]
  onRegion: (card: BatchCard, field: RegionField) => void
}): React.JSX.Element {
  const { trip } = useTrip()
  const status = cardStatus(card)
  const { form } = card
  const isLow = (f: DraftField): boolean => card.low.includes(f) && !card.confirmed.includes(f)
  const candidates = card.parsed?.candidates ?? []
  const dayItems = items.filter((i) => i.date === form.date)

  function patchForm(patch: Partial<typeof form>, ...fields: DraftField[]): void {
    const next = { ...form, ...patch }
    if (patch.date !== undefined || patch.time !== undefined) {
      next.scheduleItemId = matchScheduleItem(items, next.date, next.time)
      if (next.phaseAuto) next.phase = phaseFor(trip, next.date)
    }
    updateCard(card.id, { form: next, confirmed: confirm(card, ...fields) })
  }

  if (status === 'reading') {
    return (
      <li className="receipt-card" data-status="reading">
        <div className="receipt-head">
          <img className="receipt-thumb" src={card.url} alt="" />
          <p className="receipt-reading">읽는 중…</p>
        </div>
        <button type="button" className="icon-button receipt-remove" aria-label="이 영수증 빼기" onClick={() => removeCard(card.id)}>
          <Icon name="close" size={18} />
        </button>
      </li>
    )
  }

  return (
    <li className="receipt-card" data-status={status}>
      <div className="receipt-head">
        <button type="button" className="receipt-thumb-button" aria-label="사진에서 합계 영역 지정" onClick={() => onRegion(card, 'amount')}>
          <img className="receipt-thumb" src={card.url} alt="" />
        </button>
        <div className="receipt-head-text">
          <div className={`receipt-status receipt-status-${status}`}>
            {STATUS_LABEL[status]}
            {status === 'review' && isLow('amount') && candidates.length > 1 && ` · 합계 후보 ${candidates.length}개`}
          </div>
          {status === 'manual' && <p className="receipt-note">{card.error !== null ? '사진을 읽지 못했어요.' : '사진이 흐리거나 손글씨 영수증일 수 있어요.'} 금액을 직접 적거나 영역을 지정해 주세요.</p>}
        </div>
      </div>

      {/* 숫자 칸은 사진 옆이 아니라 카드 폭을 다 쓴다. 사진 옆에 두면 금액이 '1,'까지만 보였다 (D-77) */}
      <div className="receipt-main">
        <div className="receipt-field">
          <div className="receipt-field-head">
            <span className="receipt-field-label">합계 금액</span>
            <button type="button" className="text-button receipt-region" onClick={() => onRegion(card, 'amount')}>
              영역 지정
            </button>
          </div>
          <div className="receipt-amount-row">
            <select
              className="currency-select receipt-currency"
              aria-label="통화"
              value={form.currency}
              onChange={(e) => patchForm({ currency: e.target.value, rate: '', amountHome: '' })}
            >
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {c} {currencySymbol(c).trim()}
                </option>
              ))}
            </select>
            <AmountField
              className={`receipt-amount num${isLow('amount') ? ' is-low' : ''}`}
              currency={form.currency}
              aria-label="합계 금액"
              value={form.amount}
              placeholder="금액"
              onChange={(amount) => patchForm({ amount }, 'amount')}
            />
          </div>
        </div>

        {isLow('amount') && candidates.length > 1 && (
          <div className="choice-chips" role="group" aria-label="합계 후보">
            {candidates.map((c) => (
              <button
                key={c.amount}
                type="button"
                className="choice-chip num"
                aria-pressed={minorToInput(c.amount, form.currency) === form.amount}
                onClick={() => patchForm({ amount: minorToInput(c.amount, form.currency) }, 'amount')}
              >
                {formatMoney(c.amount, form.currency)}
              </button>
            ))}
          </div>
        )}

        <div className="receipt-field">
          <div className="receipt-field-head">
            <span className="receipt-field-label">날짜·시간</span>
            <button type="button" className="text-button receipt-region" onClick={() => onRegion(card, 'date')}>
              영역 지정
            </button>
          </div>
          <div className="receipt-row receipt-date-row">
            <input
              type="date"
              className={`receipt-input num${isLow('date') ? ' is-low' : ''}`}
              aria-label="날짜"
              value={form.date}
              onChange={(e) => patchForm({ date: e.target.value }, 'date')}
            />
            {/* 시간은 일정 편집과 같은 앱 안 휠로 고른다. 읽은 시간이 있으면 그 시간에서 열린다 (D-104) */}
            <TimeField
              className={`receipt-input${isLow('time') ? ' is-low' : ''}`}
              aria-label="시간"
              label="시간"
              value={form.time}
              fallback={RECEIPT_TIME_FALLBACK}
              onChange={(time) => patchForm({ time }, 'time')}
            />
          </div>
        </div>
        {isLow('date') && <p className="receipt-hint">날짜를 확실히 못 읽었어요. 맞으면 아래 '이대로 맞아요'를 눌러 주세요.</p>}

        <div className="receipt-field">
          <div className="receipt-field-head">
            <span className="receipt-field-label">가게</span>
            <button type="button" className="text-button receipt-region" onClick={() => onRegion(card, 'merchant')}>
              영역 지정
            </button>
          </div>
          <input
            className={`receipt-input${isLow('merchant') ? ' is-low' : ''}`}
            aria-label="가게"
            value={form.merchant}
            placeholder="가게"
            maxLength={60}
            onChange={(e) => patchForm({ merchant: e.target.value }, 'merchant')}
          />
        </div>

        <div className="receipt-row">
          <select className="entry-input" aria-label="분류" value={form.categoryId} onChange={(e) => patchForm({ categoryId: e.target.value })}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <div role="radiogroup" aria-label="결제" className="segmented">
            {(['cash', 'card'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={form.paymentMethod === m} onClick={() => patchForm({ paymentMethod: m })}>
                {m === 'cash' ? '현금' : '카드'}
              </button>
            ))}
          </div>
        </div>

        <label className="receipt-row">
          <span className="entry-label">일정</span>
          <select className="entry-input" value={form.scheduleItemId} onChange={(e) => updateCard(card.id, { form: { ...form, scheduleItemId: e.target.value } })}>
            <option value="">미배정</option>
            {dayItems.map((i) => (
              <option key={i.id} value={i.id}>
                {i.startTime !== undefined ? `${i.startTime} ` : ''}
                {i.title}
              </option>
            ))}
          </select>
        </label>

        {usesTaxFree(trip) && (
          <TaxFreeFields
            value={form.taxFree}
            travelers={trip.travelers}
            defaultPassport={form.paidBy}
            suggested={mentionsTaxFree(card.ocr?.text ?? '')}
            onChange={(taxFree) => updateCard(card.id, { form: { ...form, taxFree } })}
          />
        )}

        {status === 'review' && (
          <button type="button" className="link-button" onClick={() => updateCard(card.id, { confirmed: confirm(card, 'amount', 'date') })}>
            이대로 맞아요
          </button>
        )}
      </div>
      <button type="button" className="icon-button receipt-remove" aria-label="이 영수증 빼기" onClick={() => removeCard(card.id)}>
        <Icon name="close" size={18} />
      </button>
    </li>
  )
}

export default function ReceiptReviewScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const navigate = useNavigate()
  const batch = useBatch()
  const [state] = useLoad(async (db) => ({ categories: await listCategories(db), provider: await loadRateProvider(db) }), [trip.id])
  const [region, setRegion] = useState<{ card: BatchCard; field: RegionField } | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const pack = packForCountries(trip.countries)

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <LoadError error={state.error} />

  const cards = batch !== null && batch.trip.id === trip.id ? batch.cards : []
  const items = batchScheduleItems()
  const statuses = cards.map((c) => cardStatus(c))
  const reading = statuses.filter((s) => s === 'reading').length
  const review = statuses.filter((s) => s === 'review').length
  const manual = statuses.filter((s) => s === 'manual').length
  const savable = statuses.filter((s) => s === 'review' || s === 'ok').length
  const currencies = supportedCurrencies([trip.baseCurrency, trip.homeCurrency])
  const firstDate = cards.find((c) => !c.reading)?.form.date

  function pick(files: FileList | null): void {
    if (files !== null) addReceipts(trip, [...files])
  }

  async function readRegion(card: BatchCard, field: RegionField, area: Region): Promise<RegionValue | null> {
    const result = await recognizeRegion(card.file, area, field === 'amount' ? 'amount' : 'text', ocrLangsFor(pack))
    return readRegionValue(field, result.text, card.form.currency, pack)
  }

  function applyRegion(value: RegionValue): void {
    if (region === null) return
    const card = cards.find((c) => c.id === region.card.id)
    if (card !== undefined) {
      const next = { ...card.form, ...value.patch }
      if (value.patch.date !== undefined || value.patch.time !== undefined) {
        next.scheduleItemId = matchScheduleItem(items, next.date, next.time)
        if (next.phaseAuto) next.phase = phaseFor(trip, next.date)
      }
      const fields = Object.keys(value.patch) as DraftField[]
      updateCard(card.id, { form: next, confirmed: confirm(card, ...fields) })
    }
    setRegion(null)
  }

  async function saveAll(): Promise<void> {
    setSaving(true)
    setSaveError(null)
    try {
      const db = await openTripCountDB()
      const now = nowStamp()
      let saved = 0
      for (const card of cards) {
        const status = cardStatus(card)
        if (status !== 'review' && status !== 'ok') continue
        const image = await compressForStorage(card.file)
        await saveReceiptCard(
          db,
          { form: card.form, status, image, ocr: card.ocr, parsed: card.parsed, packId: pack.id },
          { trip, now, rateOptions: { provider: state.status === 'ready' ? state.data.provider : 'frankfurter', today: todayIso(), online: navigator.onLine } },
        )
        removeCard(card.id)
        saved++
      }
      if (saved > 0) showToast(`영수증 ${saved}건 저장했어요`)
      // 금액이 없는 카드는 저장하지 않고 남긴다
      if (manual === 0) {
        clearBatch()
        void navigate(`/trips/${trip.id}/expenses`, { replace: true })
      } else {
        setSaving(false)
      }
    } catch (e) {
      setSaveError(errorMessage(e))
      setSaving(false)
    }
  }

  async function close(): Promise<void> {
    if (cards.length > 0 && !(await askConfirm({ title: '닫을까요?', message: '저장하지 않은 영수증은 버려져요.', confirmLabel: '버리고 닫기' }))) return
    clearBatch()
    void navigate(`/trips/${trip.id}/schedule`, { replace: true })
  }

  const done = cards.length - reading
  return (
    <div className="screen-fill">
      <PinnedHero className={`hero hero-receipt ${heroArtClass(trip)}`.trim()}>
        <header className="hero-bar">
          <button type="button" className="icon-button" aria-label="닫기" onClick={() => void close()}>
            <Icon name="close" />
          </button>
          <div className="hero-bar-text">
            <h1 className="screen-title">영수증 {cards.length}장 확인</h1>
            <div className="screen-sub num">
              {firstDate !== undefined && `${formatMonthDay(firstDate)} ${weekdayKo(firstDate)} · `}
              {reading > 0 ? `${done}장 읽음, ${reading}장 읽는 중` : `${done}장 읽음`}
            </div>
          </div>
          <label className="icon-button" aria-label="영수증 더 고르기">
            <Icon name="plus" />
            <input type="file" accept="image/*" multiple hidden onChange={(e) => pick(e.target.files)} />
          </label>
        </header>
      </PinnedHero>

      <main className="screen-body">
        {cards.length === 0 ? (
          <div className="empty-block">
            <FriendSay>
              <p className="empty-text">확인할 영수증이 없어요.</p>
            </FriendSay>
            <label className="primary-button">
              앨범에서 고르기
              <input type="file" accept="image/*" multiple hidden onChange={(e) => pick(e.target.files)} />
            </label>
            <Link to={`/trips/${trip.id}/schedule`} className="text-button">
              일정으로
            </Link>
          </div>
        ) : (
          <ul className="receipt-list">
            {cards.map((card) => (
              <ReceiptCard key={card.id} card={card} categories={state.data.categories} items={items} currencies={currencies} onRegion={(c, field) => setRegion({ card: c, field })} />
            ))}
          </ul>
        )}
        {saveError !== null && (
          <div className="notice" role="alert">
            저장하지 못했어요. {saveError}
          </div>
        )}
      </main>

      {cards.length > 0 && (
        <footer className="screen-footer">
          {(review > 0 || manual > 0) && (
            <p className="footer-note">
              {review > 0 && `확인이 필요한 ${review}장은 '확인 필요' 표시와 함께 저장돼요. `}
              {manual > 0 && `금액이 없는 ${manual}장은 저장하지 않고 남겨 둬요.`}
            </p>
          )}
          <button type="button" className="primary-button" disabled={saving || reading > 0 || savable === 0} onClick={() => void saveAll()}>
            {reading > 0 ? '다 읽으면 저장할 수 있어요' : savable === cards.length ? '모두 저장' : `${savable}장 저장`}
          </button>
        </footer>
      )}

      {region !== null && (
        <RegionPicker
          imageUrl={region.card.url}
          field={region.field}
          read={(area) => readRegion(region.card, region.field, area)}
          onApply={applyRegion}
          onClose={() => setRegion(null)}
        />
      )}
    </div>
  )
}
