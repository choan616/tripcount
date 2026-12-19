// S9 결산·정산 탭 — [결산] 분류별 비율 막대·여행 중 일자별 막대·평균·단계별 합계·CSV 내보내기, [정산] 사람별 낸 돈·부담·차액과 송금 목록 (F-14·15·16·23)
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { connect, createSheetFromCsv, hasGoogleClientId, isConnected, preloadGoogle } from '../backup/drive.ts'
import { setDriveLinked } from '../backup/backup.ts'
import { listCategories } from '../db/categories.ts'
import { listExpenses } from '../db/expenses.ts'
import type { Category, CurrencyCode, Expense, ScheduleItem, Trip } from '../db/schema.ts'
import { listScheduleItems } from '../db/trips.ts'
import { sumSpending, type SpendingTotal } from '../expense/convert.ts'
import { openTripCountDB } from '../db/index.ts'
import { buildExpenseCsv, csvFileName, sheetName } from '../export/csv.ts'
import { deliverCsv } from '../export/deliver.ts'
import { PHASE_LABEL } from '../expense/phase.ts'
import { formatMoney } from '../money.ts'
import { settle, settlementOn } from '../settle/settle.ts'
import { averages, categoryShares, compactAmount, dailyTotals, METHOD_LABEL, percentText, totalsByMethod, totalsByPhase } from '../summary/summary.ts'
import { formatMonthDay, todayIso } from '../trip/dates.ts'
import { heroArtClass } from '../trip/theme.ts'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { useLoad } from '../ui/useLoad.ts'
import { TallHero } from '../ui/stickyHero.tsx'
import { totalText } from './expenseParts.tsx'
import { TripBar, TripHeader, useTrip } from './TripShell.tsx'
import { FriendSay } from '../ui/Salad.tsx'

type View = 'summary' | 'settle'

export default function SummaryScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const [params, setParams] = useSearchParams()
  // 동행자가 없거나 여행에서 정산을 껐으면 정산을 숨긴다(S9 규칙 1)
  const canSettle = settlementOn(trip)
  const view: View = canSettle && params.get('view') === 'settle' ? 'settle' : 'summary'
  // 일정 이름은 CSV 에만 쓴다. 공유 시트는 누른 직후에만 열려 누를 때 읽지 않고 미리 읽어 둔다
  const [state] = useLoad(
    async (db) => ({ expenses: await listExpenses(db, trip.id), categories: await listCategories(db), scheduleItems: await listScheduleItems(db, trip.id) }),
    [trip.id],
  )
  const data = state.status === 'ready' ? state.data : null
  const total = data === null ? null : sumSpending(data.expenses)

  return (
    <>
      <TallHero className={`hero hero-summary ${heroArtClass(trip)}`.trim()} artClass={heroArtClass(trip)} bar={<TripBar trip={trip} />}>
        <TripHeader trip={trip} />
        {/* 지출이 없어도 0 으로, 읽는 중엔 보이지 않는 자리로 둬 머리 높이가 늘 같다 — 준비물 머리처럼 (D-106) */}
        {total === null ? (
          <div className="summary-head-placeholder" aria-hidden="true">
            <SummaryHead trip={trip} expenses={[]} total={sumSpending([])} />
          </div>
        ) : (
          <SummaryHead trip={trip} expenses={data!.expenses} total={total} />
        )}
        {canSettle && (
          <div className="summary-tabs" role="tablist" aria-label="결산 보기">
            {(['summary', 'settle'] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={v === view} onClick={() => setParams(v === 'settle' ? { view: v } : {}, { replace: true })}>
                {v === 'summary' ? '결산' : '정산'}
              </button>
            ))}
          </div>
        )}
      </TallHero>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}
        {data !== null && data.expenses.length === 0 && (
          <div className="empty-block">
            <FriendSay>
              <p className="empty-text">아직 지출이 없어요. 지출이 생기면 분류별·날짜별로 정리해 보여 드려요.</p>
            </FriendSay>
          </div>
        )}
        {data !== null && data.expenses.length > 0 && total !== null && (
          <>
            <UnconfirmedNotice trip={trip} expenses={data.expenses} total={total} view={view} />
            {view === 'summary' ? (
              <>
                <SummaryView trip={trip} expenses={data.expenses} categories={data.categories} />
                <CsvExport trip={trip} expenses={data.expenses} categories={data.categories} scheduleItems={data.scheduleItems} />
              </>
            ) : (
              <SettleView trip={trip} expenses={data.expenses} />
            )}
          </>
        )}
      </main>
    </>
  )
}

/** 시안의 위쪽 큰 숫자 — 확정 합계, 미확정 통화별, 현금·카드 확정분 */
function SummaryHead({ trip, expenses, total }: { trip: Trip; expenses: Expense[]; total: SpendingTotal }): React.JSX.Element {
  const byMethod = totalsByMethod(expenses)
  const unconfirmed = [...total.unconfirmed].map(([c, a]) => formatMoney(a, c)).join(' · ')
  return (
    <div className="summary-head num">
      <div className="summary-head-label">총 지출{total.unconfirmedCount > 0 && ' · 확정분'}</div>
      <div className="summary-head-total">{formatMoney(total.home, trip.homeCurrency)}</div>
      <div className="summary-head-sub">
        {unconfirmed !== '' && (
          <>
            미확정 {unconfirmed}
            <br />
          </>
        )}
        {(['cash', 'card'] as const).map((m) => `${METHOD_LABEL[m]} ${formatMoney(byMethod[m].home, trip.homeCurrency)}`).join(' · ')}
      </div>
    </div>
  )
}

/**
 * 여행 하나의 지출을 구글 시트로 만들거나 CSV 파일로 보낸다 (F-16, D-59·60·62).
 * 구글을 쓸 수 있는 빌드는 시트가 큰 주 버튼, CSV 는 그 아래 작은 링크. 쓸 수 없으면 CSV 가 유일하니 보통 버튼으로 둔다
 */
export function CsvExport({
  trip,
  expenses,
  categories,
  scheduleItems,
  google = hasGoogleClientId(),
}: {
  trip: Trip
  expenses: Expense[]
  categories: Category[]
  scheduleItems: ScheduleItem[]
  google?: boolean
}): React.JSX.Element {
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [sheetUrl, setSheetUrl] = useState<string | null>(null)

  useEffect(() => {
    // 누른 뒤에 스크립트를 받으면 구글 로그인 팝업 허용이 풀릴 수 있어 미리 받는다. 구글 화면은 띄우지 않는다
    if (google) preloadGoogle().catch(() => {})
  }, [google])

  function csv(): string {
    return buildExpenseCsv({ trip, expenses, categories, scheduleItems })
  }

  function onExport(): void {
    setMessage(null)
    deliverCsv(csvFileName(trip.name, todayIso()), csv()).then(
      (r) => setMessage(r === 'downloaded' ? '파일을 내려받았어요.' : null),
      (e: unknown) => setMessage(`파일을 만들지 못했어요. ${errorMessage(e)}`),
    )
  }

  async function onSheet(): Promise<void> {
    setMessage(null)
    setSheetUrl(null)
    setBusy(isConnected() ? '시트 만드는 중…' : '구글에 연결하는 중…')
    try {
      // 토큰이 없으면 먼저 연결. 버튼 누르기 안에서 불러야 팝업이 뜬다
      if (!isConnected()) {
        if (!(await connect())) {
          setMessage('구글 연결을 마치지 못했어요. 다시 눌러 주세요.')
          return
        }
        await setDriveLinked(await openTripCountDB(), true)
        setBusy('시트 만드는 중…')
      }
      // 시트를 만드는 사이 누르기 허용이 풀려 바로 새 창을 열 수 없다. 열기 링크를 보여 다시 누르게 한다
      setSheetUrl(await createSheetFromCsv(sheetName(trip.name, todayIso()), csv()))
    } catch (e) {
      setMessage(`시트를 만들지 못했어요. ${errorMessage(e)}`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="summary-section csv-export" aria-labelledby="summary-csv">
      <h2 id="summary-csv" className="summary-heading">
        내보내기
      </h2>
      {google ? (
        <>
          <button type="button" className="primary-button" disabled={busy !== null} onClick={() => void onSheet()}>
            구글 시트로 열기
          </button>
          <p className="field-hint">지출 {expenses.length}건을 내 드라이브 'TripCount 내보내기' 폴더에 구글 시트로 새로 만들어요.</p>
          <button type="button" className="link-button csv-export-link" disabled={busy !== null} onClick={onExport}>
            CSV 파일로 받기(엑셀·넘버스)
          </button>
        </>
      ) : (
        <>
          <button type="button" className="secondary-button" disabled={busy !== null} onClick={onExport}>
            CSV 내보내기
          </button>
          <p className="field-hint">지출 {expenses.length}건을 엑셀·넘버스에서 열 수 있는 파일로 보내요.</p>
        </>
      )}
      {busy !== null && (
        <p className="status-line" role="status">
          {busy}
        </p>
      )}
      {sheetUrl !== null && (
        <p className="status-line" role="status">
          시트를 만들었어요.{' '}
          <a href={sheetUrl} target="_blank" rel="noreferrer" className="notice-link">
            시트 열기
          </a>
        </p>
      )}
      {message !== null && (
        <p className="status-line" role="status">
          {message}
        </p>
      )}
    </section>
  )
}

function UnconfirmedNotice({ trip, expenses, total, view }: { trip: Trip; expenses: Expense[]; total: SpendingTotal; view: View }): React.JSX.Element | null {
  if (total.unconfirmedCount === 0) return null
  const allCard = expenses.every((e) => e.amountHome !== undefined || e.paymentMethod === 'card')
  const what = `${allCard ? '카드 ' : ''}지출 ${total.unconfirmedCount}건의 원화가 비어 있어요`
  return (
    <div className="notice" role="status">
      <span className="notice-text">{view === 'settle' ? `${what}. 정산에는 넣지 않았어요` : what}</span>
      <Link to={`/trips/${trip.id}/expenses?by=date`} className="notice-link">
        입력하기
      </Link>
    </div>
  )
}

export function SummaryView({ trip, expenses, categories, today = todayIso() }: { trip: Trip; expenses: Expense[]; categories: Category[]; today?: string }): React.JSX.Element {
  const shares = categoryShares(expenses, categories)
  const avg = averages(trip, expenses, today)
  const days = dailyTotals(trip, expenses)
  const max = Math.max(0, ...days.map((d) => d.amount))
  const byPhase = totalsByPhase(expenses)
  const home = trip.homeCurrency

  return (
    <>
      <section className="summary-section" aria-labelledby="summary-category">
        <h2 id="summary-category" className="summary-heading">
          분류별
        </h2>
        {shares.length === 0 ? (
          <p className="empty-text">원화가 정해진 지출이 아직 없어요.</p>
        ) : (
          <>
            <div className="share-bar" aria-hidden="true">
              {shares.map((s) => (
                <span key={s.key} style={{ width: `${s.percent}%`, background: s.color }} />
              ))}
            </div>
            <ul className="share-list num">
              {shares.map((s) => (
                <li key={s.key}>
                  <span className="chip-dot" style={{ background: s.color }} aria-hidden="true" />
                  <span className="share-name">{s.name}</span>
                  <span className="share-percent">{percentText(s.percent)}</span>
                  <span className="share-amount">{formatMoney(s.amount, home)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {days.length > 0 && (
        <section className="summary-section" aria-labelledby="summary-days">
          <h2 id="summary-days" className="summary-heading">
            여행 중 일자별 <span className="summary-heading-sub">· 준비 기간 제외</span>
          </h2>
          <ol className="day-bars num" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(40px, 1fr))` }}>
            {days.map((d) => {
              const top = max > 0 && d.amount === max
              const height = max > 0 ? Math.max(d.amount > 0 ? 3 : 0, Math.round((d.amount / max) * 56)) : 0
              return (
                <li key={d.date} aria-label={`${formatMonthDay(d.date)} ${formatMoney(d.amount, home)}${d.unconfirmedCount > 0 ? `, 미확정 ${d.unconfirmedCount}건 빠짐` : ''}`}>
                  <span className={top ? 'day-bar-value is-top' : 'day-bar-value'} aria-hidden="true">
                    {d.amount > 0 ? compactAmount(d.amount, home) : '–'}
                  </span>
                  <span className={top ? 'day-bar is-top' : 'day-bar'} style={{ height }} aria-hidden="true" />
                  <span className="day-bar-date" aria-hidden="true">
                    {formatMonthDay(d.date)}
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      {(avg.perPerson !== null || avg.perDay !== null) && (
        <section className="summary-section" aria-labelledby="summary-average">
          <h2 id="summary-average" className="summary-heading">
            평균
          </h2>
          <ul className="share-list num">
            {avg.perPerson !== null && (
              <li>
                <span className="share-name">1인당{avg.personUnconfirmedCount > 0 && ' (미확정 빼고)'}</span>
                <span className="share-percent">{avg.perPerson.people}명</span>
                <span className="share-amount">{formatMoney(avg.perPerson.amount, home)}</span>
              </li>
            )}
            {avg.perDay !== null && (
              <li>
                <span className="share-name">하루 평균 · 여행 중{avg.dayUnconfirmedCount > 0 && ' (미확정 빼고)'}</span>
                <span className="share-percent">{avg.perDay.days}일</span>
                <span className="share-amount">{formatMoney(avg.perDay.amount, home)}</span>
              </li>
            )}
          </ul>
        </section>
      )}

      <section className="summary-section" aria-labelledby="summary-phase">
        <h2 id="summary-phase" className="summary-heading">
          단계별
        </h2>
        <ul className="share-list num">
          {(['prep', 'trip', 'after'] as const).map((p) => (
            <li key={p}>
              <span className="share-name">{PHASE_LABEL[p]}</span>
              <span className="share-percent">{byPhase[p].count}건</span>
              <span className="share-amount">{byPhase[p].count > 0 ? totalText(byPhase[p], home) : formatMoney(0, home)}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

export function SettleView({ trip, expenses }: { trip: Trip; expenses: Expense[] }): React.JSX.Element {
  const result = settle(trip.travelers, expenses)
  const names = new Map(result.people.map((p) => [p.id, p.name] as const))
  const home: CurrencyCode = trip.homeCurrency
  const counted = expenses.length - result.excludedCount - result.skippedCount

  return (
    <>
      <section className="summary-section" aria-labelledby="settle-transfers">
        <h2 id="settle-transfers" className="summary-heading">
          누가 누구에게
        </h2>
        {counted === 0 ? (
          <p className="empty-text">원화가 정해진 지출이 생기면 정산해 드려요.</p>
        ) : result.transfers.length === 0 ? (
          <p className="empty-text">주고받을 돈이 없어요. 모두 자기 몫만큼 냈어요.</p>
        ) : (
          <ul className="transfer-list num">
            {result.transfers.map((t) => (
              <li key={`${t.from}-${t.to}`}>
                <span className="transfer-who">
                  <span className="visually-hidden">보내는 사람</span> {names.get(t.from)} <span aria-hidden="true">→</span>
                  <span className="visually-hidden">, 받는 사람</span> {names.get(t.to)}
                </span>
                <span className="transfer-amount">{formatMoney(t.amount, home)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="summary-section" aria-labelledby="settle-people">
        <h2 id="settle-people" className="summary-heading">
          사람별 <span className="summary-heading-sub">· 지출 {counted}건 기준</span>
        </h2>
        {result.skippedCount > 0 && <p className="empty-text">정산에서 빼기로 고른 지출 {result.skippedCount}건은 넣지 않았어요.</p>}
        <ul className="person-list num">
          {result.people.map((p) => (
            <li key={p.id}>
              <div className="person-row">
                <span className="person-name">{p.name}</span>
                <span className={p.net > 0 ? 'person-net is-plus' : 'person-net'}>
                  {p.net === 0 ? '주고받을 돈 없음' : p.net > 0 ? `${formatMoney(p.net, home)} 받을 돈` : `${formatMoney(-p.net, home)} 보낼 돈`}
                </span>
              </div>
              <div className="person-sub">
                낸 돈 {formatMoney(p.paid, home)} · 부담할 돈 {formatMoney(p.owed, home)}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
