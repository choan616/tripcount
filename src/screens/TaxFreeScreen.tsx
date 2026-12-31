// 면세 확인 목록 — 출국 날 공항에서 볼 순서와 주의, 여권별 면세 영수증(사진·가게·금액), 세관 확인 표시. 환급액은 매장·업체 수수료가 달라 셈하지 않는다 (F-31, D-154)
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { listCategories } from '../db/categories.ts'
import { listExpenses, setTaxFreeChecked } from '../db/expenses.ts'
import { openTripCountDB } from '../db/index.ts'
import type { Category } from '../db/schema.ts'
import { groupByPassport, taxFreeExpenses, uncheckedCount, type PassportGroup, type TaxFreeExpense } from '../expense/taxFree.ts'
import { formatMoney } from '../money.ts'
import { formatMonthDay, weekdayKo } from '../trip/dates.ts'
import { heroArtClass } from '../trip/theme.ts'
import { Icon } from '../ui/icons.tsx'
import PhotoViewer from '../ui/PhotoViewer.tsx'
import { FriendSay } from '../ui/Salad.tsx'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { PinnedHero } from '../ui/stickyHero.tsx'
import { useBack } from '../ui/useBack.ts'
import { useLoad } from '../ui/useLoad.ts'
import { expenseLabel } from './expenseParts.tsx'
import { useTrip } from './TripShell.tsx'

const CUSTOMS_GUIDE = 'https://www.customs.go.jp/kaigairyoko/taxrefund/jpn.htm'

function ReceiptThumb({ image, label, onOpen }: { image: Blob; label: string; onOpen: (url: string) => void }): React.JSX.Element {
  const url = useMemo(() => URL.createObjectURL(image), [image])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return (
    <button type="button" className="photo-thumb" aria-label={`${label} 영수증 크게 보기`} onClick={() => onOpen(url)}>
      <img src={url} alt="" />
    </button>
  )
}

/** 공항에서 할 일. 2026-12 관광청·세관 안내 기준 */
export function TaxFreeSteps(): React.JSX.Element {
  return (
    <>
      <ol className="tax-free-steps">
        <li>면세로 산 물건을 모두 꺼내기 쉽게 챙겨요.</li>
        <li>
          <b>가방을 부치기 전에</b> 여권 주인이 세관 단말기에 여권을 대요.
        </li>
        <li>초록이면 끝, 빨강이면 옆 세관에 물건을 보여 줘요.</li>
      </ol>
      <div className="notice">
        <span className="tax-free-note">먹거나 쓴 음식·화장품이 있거나 물건이 하나라도 빠진 영수증은 통째로 환급이 안 돼요. 단말기에 대기 전에 세관 직원에게 말해요.</span>
      </div>
    </>
  )
}

export function PassportSection({
  group,
  categories,
  tripId,
  photo,
  onCheck,
}: {
  group: PassportGroup
  categories: ReadonlyMap<string, Category>
  tripId: string
  /** 줄 앞 영수증 사진. 없으면 빈 상자 */
  photo: (expense: TaxFreeExpense) => React.ReactNode
  onCheck: (ids: string[], checked: boolean) => void
}): React.JSX.Element {
  const left = group.expenses.filter((e) => e.taxFree.checked !== true)
  const title = group.traveler === null ? '여권 주인을 다시 골라 주세요' : `${group.traveler.name} 여권`
  return (
    <section className="expense-group" aria-label={title}>
      <div className="day-heading">
        <h2 className="day-title">
          {title}
          <span className="day-sub num"> {group.expenses.length}건</span>
        </h2>
        {left.length > 1 && (
          <button type="button" className="text-button tax-free-all" onClick={() => onCheck(left.map((e) => e.id), true)}>
            모두 확인함
          </button>
        )}
      </div>
      <ul className="saved-place-list">
        {group.expenses.map((e) => {
          const name = expenseLabel(e, categories)
          const date = e.spentAt.slice(0, 10)
          return (
            <li key={e.id} className="saved-place-row">
              {photo(e)}
              <Link to={`/trips/${tripId}/expenses/${e.id}`} className="saved-place-main" aria-label={`${name} 지출 고치기`}>
                <div className="saved-place-text">
                  <div className="row-title">{name}</div>
                  <div className="row-sub num">
                    {formatMonthDay(date)} {weekdayKo(date)} · {formatMoney(e.amount, e.currency)}
                  </div>
                  {e.taxFree.registered !== true && <div className="row-sub tax-free-todo">환급 등록이 남았어요</div>}
                </div>
              </Link>
              <label className="tax-free-check">
                <input type="checkbox" checked={e.taxFree.checked === true} aria-label={`${name} 세관 확인함`} onChange={(ev) => onCheck([e.id], ev.target.checked)} />
                <span aria-hidden="true">확인</span>
              </label>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function TaxFreeScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const back = useBack(`/trips/${trip.id}/expenses`)
  const [state, reload] = useLoad(
    async (db) => {
      const expenses = taxFreeExpenses(await listExpenses(db, trip.id))
      const images = new Map<string, Blob>()
      for (const e of expenses) {
        const [receipt] = await db.getAllFromIndex('receipts', 'by-expense', e.id)
        if (receipt !== undefined) images.set(e.id, receipt.image)
      }
      return { expenses, images, categories: new Map((await listCategories(db)).map((c) => [c.id, c] as const)) }
    },
    [trip.id],
  )
  const [viewing, setViewing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const check = (ids: string[], checked: boolean): void => {
    setError(null)
    openTripCountDB()
      .then((db) => setTaxFreeChecked(db, ids, checked))
      .then(reload)
      .catch((e: unknown) => setError(errorMessage(e)))
  }
  const data = state.status === 'ready' ? state.data : null
  const left = data === null ? 0 : uncheckedCount(data.expenses)

  return (
    <div className="screen-fill">
      <PinnedHero className={`hero hero-receipt ${heroArtClass(trip)}`.trim()}>
        <header className="hero-bar">
          <button type="button" className="icon-button" aria-label="뒤로" onClick={back}>
            <Icon name="back" />
          </button>
          <div className="hero-bar-text">
            <h1 className="screen-title">면세 확인</h1>
            <div className="screen-sub num">{data === null || data.expenses.length === 0 ? '출국 날 공항에서' : left === 0 ? `${data.expenses.length}건 모두 확인했어요` : `${data.expenses.length}건 중 ${left}건 남음`}</div>
          </div>
          <span className="icon-button-spacer" />
        </header>
      </PinnedHero>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}
        {data !== null && data.expenses.length === 0 && (
          <FriendSay>
            <p className="empty-text">영수증을 등록할 때 '면세로 샀어요'를 켜면 여기에 모여요.</p>
          </FriendSay>
        )}
        {data !== null && data.expenses.length > 0 && (
          <>
            <TaxFreeSteps />
            {error !== null && (
              <div className="notice" role="alert">
                표시하지 못했어요. {error}
              </div>
            )}
            {groupByPassport(data.expenses, trip.travelers).map((g) => (
              <PassportSection
                key={g.traveler?.id ?? 'unknown'}
                group={g}
                categories={data.categories}
                tripId={trip.id}
                onCheck={check}
                photo={(e) => {
                  const image = data.images.get(e.id)
                  if (image !== undefined) return <ReceiptThumb image={image} label={expenseLabel(e, data.categories)} onOpen={setViewing} />
                  // 동행자가 올린 사진은 이 기기에 없어 드라이브에서 연다 (D-61)
                  if (e.receiptPhoto !== undefined)
                    return (
                      <a href={e.receiptPhoto.url} target="_blank" rel="noreferrer" className="tax-free-no-photo" aria-label="드라이브에서 영수증 보기">
                        <Icon name="image" size={18} />
                      </a>
                    )
                  return <span className="tax-free-no-photo" aria-hidden="true" />
                }}
              />
            ))}
            <p className="place-thumb-credit">
              산 날부터 90일 안에 출국할 때만 돼요. 돌려받는 금액과 수수료는 매장·환급 업체마다 달라요. 2026년 12월 안내 기준이에요.{' '}
              <a href={CUSTOMS_GUIDE} target="_blank" rel="noreferrer">
                일본 세관 안내
              </a>
            </p>
          </>
        )}
      </main>
      {viewing !== null && <PhotoViewer src={viewing} alt="영수증 사진" onClose={() => setViewing(null)} />}
    </div>
  )
}
