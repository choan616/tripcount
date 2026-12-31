// S3 일정 탭 — 날짜 칩, 그날 원화 합계, 일정 타임라인(길게 눌러 끌면 순서 바꾸기)과 일정별 지출, 미배정 묶음, 일정 누르기(위치가 있으면 앱 안 하루 지도의 그 핀, 없으면 편집)와 밀어서 수정·삭제(지우면 되돌리기 알림), 하루 지도(위치 있는 일정이 있으면 늘 작은 창), 사용 안내 토스트, 일행에게 알리기(공유 창), 가로 카드로 넘겨 보기, 목록을 옆으로 밀어 날짜 넘기기(앞뒤 날이 옆에 붙어 따라옴) (F-03·04·12·27·30, D-54·55·82·91·92·119·137·153)
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { listCategories } from '../db/categories.ts'
import { listExpenses } from '../db/expenses.ts'
import { openTripCountDB } from '../db/index.ts'
import { listPlaces } from '../db/places.ts'
import type { Category, CurrencyCode, Expense, ScheduleItem } from '../db/schema.ts'
import { deleteScheduleItem, listScheduleItems, moveScheduleItem, moveScheduleItemToDate, restoreScheduleSlots, undoUnschedule } from '../db/trips.ts'
import { sameCurrencyTotal, sumSpending } from '../expense/convert.ts'
import { formatMoney } from '../money.ts'
import { mapStops, type MapFocus } from '../map/route.ts'
import { routeStopCount, routeUrls } from '../maps.ts'
import { dayTabs, initialTabKey, itemsForTab, newItemDate, type DayTab } from '../schedule/days.ts'
import { deckCards, startCard } from '../schedule/deck.ts'
import { outOfOrderTimes, slotAt } from '../schedule/order.ts'
import { neighborTabKey } from '../schedule/swipe.ts'
import { koreanDay, scheduleNotice } from '../schedule/notice.ts'
import { daySpending } from '../schedule/spending.ts'
import { dayOfTrip, formatMonthDay, nowLocal, todayIso, weekdayKo } from '../trip/dates.ts'
import { heroArtClass } from '../trip/theme.ts'
import { Icon } from '../ui/icons.tsx'
import { LoadError, Loading } from '../ui/Status.tsx'
import { useDaySwipe } from '../ui/useDaySwipe.ts'
import { useRowSwipe } from '../ui/useRowSwipe.ts'
import { ROW_ACTIONS_PX } from '../schedule/rowSwipe.ts'
import { useLoad } from '../ui/useLoad.ts'
import { useLongPressDrag } from '../ui/useLongPressDrag.ts'
import { DAY_DROP, nearestChip } from '../schedule/dayDrop.ts'
import { currentToast, showToast } from '../ui/toast.ts'
import { SCHEDULE_GUIDE_MS, scheduleGuide } from '../schedule/guide.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'
import { DayMap } from './DayMap.tsx'
import { expenseLabel, ExpenseRow, totalText } from './expenseParts.tsx'
import NoticeDialog from './NoticeDialog.tsx'
import { ScheduleDeck } from './ScheduleDeck.tsx'
import { TripHeader, useTrip } from './TripShell.tsx'
import { FriendSay } from '../ui/Salad.tsx'
import { TaxFreeLink } from './TaxFreeLink.tsx'

function dayHeading(tab: DayTab, trip: Parameters<typeof dayOfTrip>[0]): { title: string; sub: string } {
  if (tab.key === 'prep') return { title: '준비 기간', sub: `${formatMonthDay(tab.dates[0]!)} – ${formatMonthDay(tab.dates.at(-1)!)}` }
  if (tab.key === 'outside') return { title: '기간 밖 일정', sub: '여행 날짜를 바꾸면서 기간 밖으로 밀려났어요' }
  const date = tab.dates[0]!
  const day = dayOfTrip(trip, date)
  return { title: `${formatMonthDay(date)} ${weekdayKo(date)}`, sub: day === null ? '' : `Day ${day}` }
}

/**
 * 구글 지도 '동선 열기'(D-78). 생각보다 쓸모가 적어 화면에서 뺐다(D-137) — 구글 지도 연계는 서비스화 때 다시 본다.
 * 그때 되살릴 수 있게 코드는 남긴다(지금은 아무 데서도 그리지 않는다)
 */
export function RouteLinks({ items }: { items: ScheduleItem[] }): React.JSX.Element | null {
  const urls = routeUrls(items)
  if (urls.length === 0) return null
  const count = routeStopCount(items)
  return (
    <div className="chip-row route-links">
      {urls.map((url, i) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="route-chip">
          <Icon name="route" size={16} />
          {urls.length === 1 ? `동선 열기 · ${count}곳` : `동선 열기 ${i + 1}/${urls.length}`}
        </a>
      ))}
    </div>
  )
}

/** 일정 카드의 금액 — 한 통화면 그 통화로(시안 S3), 섞였으면 원화 합계로 */
function itemTotalText(expenses: readonly Expense[], home: CurrencyCode): string {
  const same = sameCurrencyTotal(expenses)
  return same !== null ? formatMoney(same.amount, same.currency) : totalText(sumSpending(expenses), home)
}

export function ItemRow({
  item,
  showDate,
  tripId,
  expenses,
  categories,
  homeCurrency,
  dropActive,
  dropSide,
  timeOff,
  pinNumber,
  onShowOnMap,
  onDelete,
  dragProps,
  swipeProps,
  onRevealActions,
}: {
  item: ScheduleItem
  showDate: boolean
  tripId: string
  expenses: Expense[]
  categories: ReadonlyMap<string, Category>
  homeCurrency: CurrencyCode
  dropActive: boolean
  /** 끌고 있는 일정을 놓으면 이 일정의 앞·뒤 어디에 들어가는지 */
  dropSide: 'before' | 'after' | undefined
  /** 앞선 일정보다 이른 시간 — 순서는 끌기가 정하고 시간은 표시만 하므로 흐리게 보인다 */
  timeOff: boolean
  /** 하루 지도에서 이 일정의 핀 번호. 위치가 없으면 undefined */
  pinNumber: number | undefined
  /** 위치(좌표)가 있는 일정이면 일정을 누를 때 앱 안 하루 지도에서 이 핀을 보인다(D-73·78). 없으면 누르면 편집으로 간다 */
  onShowOnMap: (() => void) | undefined
  /** 목록에서 바로 지우기(D-119). 확인 창 없이 지우고 알림의 '되돌리기'로 살린다. undefined 면(옆 날 미리보기) 밀어서 나오는 수정·삭제를 그리지 않는다 */
  onDelete: (() => void) | undefined
  /** 제목 영역(.timeline-main)을 길게 눌러 끌기(D-132). 손잡이는 너무 쉽게 끌려 뺐다. 옆 날 미리보기는 빈 객체 */
  dragProps: React.HTMLAttributes<HTMLElement> & { 'data-dragging'?: boolean }
  /** 줄 앞면을 왼쪽으로 밀어 수정·삭제를 여는 손가락 처리(D-123, `useRowSwipe` 의 bind). 옆 날 미리보기는 undefined */
  swipeProps: (React.HTMLAttributes<HTMLElement> & { 'data-open'?: boolean }) | undefined
  /** 키보드로 수정·삭제 버튼에 왔을 때 줄을 열어 버튼이 보이게 한다 */
  onRevealActions: (() => void) | undefined
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const editPath = `/trips/${tripId}/schedule/${item.id}`
  // 끌기는 제목 영역에서만 시작한다(D-132). 끄는 중 표시(data-dragging)는 줄 전체에 둔다
  const { 'data-dragging': dragging, ...titleDragProps } = dragProps
  const mainContent = (
    <>
      <div className="row-title">
        {pinNumber !== undefined && (
          <span className="map-pin map-pin-inline num" aria-label={`지도 핀 ${pinNumber}`}>
            {pinNumber}
          </span>
        )}
        {item.title}
      </div>
      {item.place !== undefined && <div className="row-sub">{item.place}</div>}
      {item.transit !== undefined && <div className="row-memo">{item.transit}</div>}
      {item.tips !== undefined && <div className="row-memo">{item.tips}</div>}
      {item.memo !== undefined && <div className="row-memo">{item.memo}</div>}
    </>
  )
  return (
    <li className="timeline-row" data-swipe-id={item.id} data-drop-id={item.id} data-drop-active={dropActive || undefined} data-drop-side={dropSide} data-dragging={dragging}>
      {/* 밀면 앞면이 왼쪽으로 물러나고 뒤에 깔린 수정·삭제가 보인다(D-123) */}
      <div className="timeline-front" {...swipeProps}>
      <div className="timeline-time num" data-off={timeOff || undefined} title={timeOff ? '앞 일정보다 이른 시간이에요' : undefined}>
        {showDate && <div>{formatMonthDay(item.date)}</div>}
        <div>{item.startTime ?? ''}</div>
        <div>{item.endTime ?? ''}</div>
      </div>
      <div className="timeline-body">
        <div className="timeline-head">
          {onShowOnMap !== undefined ? (
            // 위치가 있는 일정은 누르면 앱 안 지도의 그 핀으로(D-78). 길게 눌러 끌기는 그대로
            <button type="button" className="timeline-main" onClick={onShowOnMap} aria-label={`${item.title} 지도에서 보기`} {...titleDragProps}>
              {mainContent}
            </button>
          ) : (
            <Link to={editPath} className="timeline-main" draggable={false} {...titleDragProps}>
              {mainContent}
            </Link>
          )}
        </div>
        {expenses.length > 0 && (
          <button type="button" className="spend-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            <span>지출 {expenses.length}건</span>
            <span className="num spend-total">{itemTotalText(expenses, homeCurrency)}</span>
            <Icon name={open ? 'up' : 'down'} size={16} />
          </button>
        )}
        {open && (
          <ul className="expense-list nested">
            {expenses.map((e) => (
              <ExpenseRow key={e.id} expense={e} categories={categories} tripId={tripId} homeCurrency={homeCurrency} showTime={false} />
            ))}
          </ul>
        )}
      </div>
      </div>
      {onDelete !== undefined && (
        <div className="swipe-actions" onFocus={onRevealActions}>
          <Link to={editPath} className="swipe-action swipe-edit" draggable={false} aria-label={`${item.title} 수정`}>
            <Icon name="edit" size={20} />
            <span>수정</span>
          </Link>
          <button type="button" className="swipe-action swipe-delete" onClick={onDelete} aria-label={`${item.title} 삭제`}>
            <Icon name="trash" size={20} />
            <span>삭제</span>
          </button>
        </div>
      )}
    </li>
  )
}

/**
 * 일정 목록 위 한 줄 — '카드로 넘겨 보기'(여행일에 일정이 있을 때, D-153), 이날 지출 합계와, 기간 밖 칩이면 그 까닭. 날짜 제목은 위 날짜 칩과 겹쳐 뺐다(D-137).
 * 보일 것이 없으면 그리지 않는다
 */
function DaySummary({ tab, total, count, onOpenDeck }: { tab: DayTab; total: string | null; count: number; onOpenDeck?: () => void }): React.JSX.Element | null {
  const note = tab.key === 'outside' ? '여행 날짜를 바꾸면서 기간 밖으로 밀려난 일정이에요' : null
  const deck = count > 0 && tab.key !== 'prep' && tab.key !== 'outside'
  if (note === null && total === null && !deck) return null
  return (
    <div className="day-summary">
      {deck && (
        <button type="button" className="route-chip day-deck-chip" onClick={onOpenDeck}>
          <Icon name="image" size={16} /> 카드로 넘겨 보기
        </button>
      )}
      {note !== null && <span className="day-summary-note">{note}</span>}
      {total !== null && (
        <span className="day-total num" aria-label={`이날 지출 ${total}`}>
          {total}
        </span>
      )}
    </div>
  )
}

/**
 * 밀고 있을 때 오늘 내용 옆에 붙어 따라오는 앞날·다음 날 내용(D-92). 보기만 하는 모양이라 누를 수 없고(inert),
 * 지도는 만들지 않고 같은 크기 빈 상자로 둔다 — 넘기고 나면 진짜 화면이 같은 자리에 그려지고 지도를 불러온다
 */
export function DayPeek({
  side,
  tab,
  tabs,
  items,
  expenses,
  categories,
  trip,
}: {
  side: 'prev' | 'next'
  tab: DayTab
  tabs: readonly DayTab[]
  items: readonly ScheduleItem[]
  expenses: readonly Expense[]
  categories: ReadonlyMap<string, Category>
  trip: Parameters<typeof dayOfTrip>[0] & { id: string; homeCurrency: CurrencyCode }
}): React.JSX.Element {
  const dayItems = itemsForTab(tab, tabs, items)
  const spending = daySpending(tab, tabs, dayItems, items, expenses)
  const { stops, missing } = mapStops(dayItems)
  const pinNumbers = new Map(stops.map((s) => [s.id, s.number] as const))
  const timesOff = outOfOrderTimes(dayItems)
  return (
    <div className={`day-peek day-peek-${side}`} aria-hidden="true" inert>
      <DaySummary tab={tab} total={spending.total.count > 0 ? totalText(spending.total, trip.homeCurrency) : null} count={dayItems.length} />
      {tab.dates[0] === trip.endDate && tab.key !== 'prep' && <TaxFreeLink tripId={trip.id} expenses={expenses} pendingOnly />}
      {stops.length > 0 && (
        <div className="day-map">
          <div className="day-map-box" />
          {missing.length > 0 && (
            <p className="day-map-missing">
              위치 없는 일정 {missing.length}곳: {missing.map((item) => item.title).join(', ')}
            </p>
          )}
        </div>
      )}
      {dayItems.length === 0 ? (
        <FriendSay>
          <p className="empty-text">이날 일정이 없어요.</p>
        </FriendSay>
      ) : (
        <ul className="timeline">
          {dayItems.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              tripId={trip.id}
              showDate={tab.dates.length !== 1}
              expenses={spending.byItem.get(item.id) ?? []}
              categories={categories}
              homeCurrency={trip.homeCurrency}
              dropActive={false}
              dropSide={undefined}
              timeOff={timesOff.has(item.id)}
              pinNumber={pinNumbers.get(item.id)}
              onShowOnMap={undefined}
              onDelete={undefined}
              dragProps={{}}
              swipeProps={undefined}
              onRevealActions={undefined}
            />
          ))}
        </ul>
      )}
      {spending.unassigned.length > 0 && (
        <div className="unassigned">
          <div className="unassigned-head">
            <span>
              미배정 <span className="sub">· 길게 눌러 일정 위에 놓으세요</span>
            </span>
            <span className="num">{totalText(sumSpending(spending.unassigned), trip.homeCurrency)}</span>
          </div>
          <ul className="expense-list">
            {spending.unassigned.map((e) => (
              <ExpenseRow key={e.id} expense={e} categories={categories} tripId={trip.id} homeCurrency={trip.homeCurrency} showTime />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * 끄는 일정 이름표. 손가락 위에 뜬다. 날짜 칩 위에 오면 손가락에 가린 칩 대신 놓을 날을 크게 보인다(D-122).
 * 머리 맨 위에서 화면 밖으로 나가지 않게 위쪽을 붙든다
 */
function DragGhost({ item, x, y, toDate }: { item: ScheduleItem; x: number; y: number; toDate: string | null }): React.JSX.Element {
  const moving = toDate !== null && toDate !== item.date
  return (
    <div className="drag-ghost" data-target={moving || undefined} style={{ left: moving ? Math.min(Math.max(x, 110), window.innerWidth - 110) : x, top: Math.max(y, moving ? 132 : 72) }} aria-hidden="true">
      {moving ? (
        <>
          <span className="drag-ghost-day">
            {formatMonthDay(toDate)}({weekdayKo(toDate)})에 놓기
          </span>
          <span className="drag-ghost-title">{item.title}</span>
        </>
      ) : (
        <>
          {item.startTime !== undefined && `${item.startTime} · `}
          {item.title}
        </>
      )}
    </div>
  )
}

/** 찜한 장소(자주 가는 곳·가고 싶은 곳, D-133·138)로 가는 링크. 보던 날을 들고 가 일정에 넣을 때 그날로 연다 */
function PlacesLink({ tripId, date, count }: { tripId: string; date: string | undefined; count: number }): React.JSX.Element {
  return (
    <Link to={`/trips/${tripId}/schedule/places${date === undefined ? '' : `?date=${date}`}`} className="text-button add-item">
      <Icon name="star" size={18} /> 찜한 장소{count > 0 ? ` ${count}` : ''}
    </Link>
  )
}

/** 안내 토스트를 이번 실행에서 이미 보였는지. 화면을 오갈 때마다 띄우면 성가셔 앱을 연 뒤 한 번만 */
let guideShown = false

export default function ScheduleScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const [params, setParams] = useSearchParams()
  const [state, reload] = useLoad(
    async (db) => ({
      items: await listScheduleItems(db, trip.id),
      expenses: await listExpenses(db, trip.id),
      categories: new Map((await listCategories(db)).map((c) => [c.id, c] as const)),
      placeCount: (await listPlaces(db, trip.id)).length,
    }),
    [trip.id],
  )

  const items = state.status === 'ready' ? state.data.items : []
  const tabs = dayTabs(trip, items)
  const requested = params.get('day')
  const activeKey = tabs.some((t) => t.key === requested) ? requested : initialTabKey(tabs, todayIso())
  const active = tabs.find((t) => t.key === activeKey) ?? null
  const dayItems = active === null ? [] : itemsForTab(active, tabs, items)
  const heading = active === null ? null : dayHeading(active, trip)
  const spending = active === null || state.status !== 'ready' ? null : daySpending(active, tabs, dayItems, items, state.data.expenses)
  const categories = state.status === 'ready' ? state.data.categories : new Map<string, Category>()
  const [moveError, setMoveError] = useState<string | null>(null)
  // 미배정 지출을 길게 눌러 일정 카드에 놓으면 그 일정에 붙인다
  const { drag, bind } = useLongPressDrag<Expense>((expense, itemId) => {
    if (itemId === null || itemId.startsWith(DAY_DROP)) return
    setMoveError(null)
    openTripCountDB()
      .then(async (db) => {
        const fresh = await db.get('expenses', expense.id)
        if (fresh !== undefined) await db.put('expenses', { ...fresh, scheduleItemId: itemId })
      })
      .then(reload)
      .catch((e: unknown) => setMoveError(e instanceof Error ? e.message : String(e)))
  })
  // 일정을 길게 눌러 끌어 같은 날 안에서 옮긴다 (D-55). 놓을 자리는 손가락 높이로 정한다 —
  // 일정 위쪽 반이면 그 앞, 아래쪽 반이면 그 뒤. 일정 사이 틈이나 목록 밖에서 떼도 가까운 자리로 들어간다
  const timelineRef = useRef<HTMLUListElement>(null)
  const [orderError, setOrderError] = useState<string | null>(null)
  /** 끄는 일정을 뺀 같은 날 일정(화면 순서)과, 손가락 높이 y 에서의 자리 번호 */
  const slotFor = (dragged: ScheduleItem, y: number): { others: ScheduleItem[]; slot: number } => {
    const others = dayItems.filter((i) => i.date === dragged.date && i.id !== dragged.id)
    const mids = others.map((i) => {
      const rect = timelineRef.current?.querySelector(`[data-drop-id="${CSS.escape(i.id)}"]`)?.getBoundingClientRect()
      return rect === undefined ? Number.NEGATIVE_INFINITY : rect.top + rect.height / 2
    })
    return { others, slot: slotAt(mids, y) }
  }
  // 날짜 칩은 작아 손가락에 가린다(D-122). 손가락이 붙은 머리(칩 줄 아래 끝까지) 안에 있으면 가로로 가장 가까운 하루짜리 칩을 놓을 자리로 본다
  const dayTarget = (x: number, y: number): string | null => {
    const row = tabsRef.current
    const rowBox = row?.getBoundingClientRect()
    if (row == null || rowBox == null || y > rowBox.bottom) return null
    // 칩 줄 기준으로 잰다. PC 처럼 앱이 화면 가운데 폭이면(D-134) 줄 밖으로 밀려 안 보이는 칩도 화면 안에 있다
    const chips = [...row.querySelectorAll<HTMLElement>('[data-drop-id]')].map((el) => {
      const box = el.getBoundingClientRect()
      return { id: el.dataset.dropId!, left: box.left - rowBox.left, right: box.right - rowBox.left }
    })
    return nearestChip(chips, x - rowBox.left, rowBox.width)
  }
  const { drag: itemDrag, bind: bindItem } = useLongPressDrag<ScheduleItem>((item, target, point) => {
    // 날짜 칩에 놓으면 그날로 옮긴다(D-121). 시간은 그대로, 자리는 그날 시간 순서에 맞춘다
    if (target?.startsWith(DAY_DROP) === true) {
      moveToDay(item, target.slice(DAY_DROP.length))
      return
    }
    const { slot } = slotFor(item, point.y)
    setOrderError(null)
    openTripCountDB()
      .then((db) => moveScheduleItem(db, trip.id, item.id, slot))
      .then(reload)
      .catch((e: unknown) => setOrderError(e instanceof Error ? e.message : String(e)))
  }, dayTarget)
  // 일정 줄을 왼쪽으로 밀면 수정·삭제가 나온다(D-123). 끌기 중에는 받지 않는다
  const rowSwipe = useRowSwipe({ width: ROW_ACTIONS_PX, blocked: () => itemDrag !== null || drag !== null })
  const closeRow = rowSwipe.setOpenId
  // 다른 날로 넘기면 열려 있던 줄을 닫는다
  useEffect(() => closeRow(null), [activeKey, closeRow])
  const moveToDay = (item: ScheduleItem, date: string): void => {
    if (item.date === date) return
    setOrderError(null)
    openTripCountDB()
      .then(async (db) => {
        const before = await moveScheduleItemToDate(db, trip.id, item.id, date)
        reload()
        if (before === null) return
        showToast(`'${item.title}' 일정을 ${formatMonthDay(date)}로 옮겼어요`, {
          label: '되돌리기',
          run: () => {
            openTripCountDB()
              .then((fresh) => restoreScheduleSlots(fresh, [before]))
              .then(reload)
              .catch((e: unknown) => setOrderError(`되돌리지 못했어요. ${e instanceof Error ? e.message : String(e)}`))
          },
        })
      })
      .catch((e: unknown) => setOrderError(e instanceof Error ? e.message : String(e)))
  }
  // 목록에서 바로 지우기(D-119) — 줄을 왼쪽으로 밀면 나오는 삭제 버튼 한 번으로 지운다(D-123).
  // 장소는 찜한 장소(가고 싶은 곳)로 옮긴다(D-152). 확인 창 대신 알림의 '되돌리기'로 같은 id 일정과 미배정으로 돌린 지출을 되살리고 옮긴 장소를 뺀다
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const removeItem = (item: ScheduleItem): void => {
    setDeleteError(null)
    // 되돌리면 같은 id 로 돌아오므로 열린 채 되살아나지 않게 닫아 둔다
    rowSwipe.setOpenId(null)
    openTripCountDB()
      .then(async (db) => {
        const { detached, wishId, moved } = await deleteScheduleItem(db, item, { id: crypto.randomUUID(), createdAt: nowLocal() })
        reload()
        // 알림은 한 줄이라(D-141) 옮겼을 때는 이름을 빼고 옮긴 것만 알린다
        showToast(moved ? '찜한 장소로 옮겼어요' : `'${item.title}' 일정을 지웠어요`, {
          label: '되돌리기',
          run: () => {
            // 알림이 떠 있는 사이 DB 연결이 바뀌었을 수 있어(백업 복원 등) 다시 연다
            openTripCountDB()
              .then((fresh) => undoUnschedule(fresh, item, detached, wishId))
              .then(reload)
              .catch((e: unknown) => setDeleteError(`되돌리지 못했어요. ${e instanceof Error ? e.message : String(e)}`))
          },
        })
      })
      .catch((e: unknown) => setDeleteError(`지우지 못했어요. ${e instanceof Error ? e.message : String(e)}`))
  }
  const timesOff = outOfOrderTimes(dayItems)
  // 하루 지도 — 좌표가 있는 일정을 화면 순서(D-55) 그대로 번호를 매긴다. 켜고 끄는 토글 없이 핀이 있으면 늘 보인다(D-137)
  const { stops, missing } = mapStops(dayItems)
  const pinNumbers = new Map(stops.map((s) => [s.id, s.number] as const))
  /** 목록의 지도 버튼으로 고른 핀. seq 는 같은 핀을 다시 눌러도 다시 옮기게 한다 */
  const [mapFocus, setMapFocus] = useState<MapFocus | null>(null)
  const showOnMap = (id: string): void => {
    setMapFocus((f) => ({ id, seq: (f?.seq ?? 0) + 1 }))
  }
  // 놓으면 들어갈 자리를 선으로 보인다. 제자리로 돌아가는 자리면 선을 그리지 않는다
  const dropLine = ((): { id: string; side: 'before' | 'after' } | null => {
    if (itemDrag === null || itemDrag.over?.startsWith(DAY_DROP) === true) return null
    const { others, slot } = slotFor(itemDrag.item, itemDrag.y)
    const sameDay = dayItems.filter((i) => i.date === itemDrag.item.date)
    if (others.length === 0 || sameDay.findIndex((i) => i.id === itemDrag.item.id) === slot) return null
    return slot < others.length ? { id: others[slot]!.id, side: 'before' } : { id: others.at(-1)!.id, side: 'after' }
  })()
  const dropSide = (target: ScheduleItem): 'before' | 'after' | undefined => (dropLine?.id === target.id ? dropLine.side : undefined)
  // 준비·여행일 칩에서 새 일정의 기본 날짜. 기간 밖 칩에서는 첫 여행일
  // 일행에게 알리기 — 동행자가 있는 여행에서만. 글은 누를 때 지금 화면 일정으로 만든다 (D-82)
  const [noticeText, setNoticeText] = useState<string | null>(null)
  const canNotice = trip.travelers.length > 1 && active !== null && heading !== null
  const openNotice = (): void => {
    if (active === null || heading === null) return
    const single = active.dates.length === 1 && active.key !== 'prep' && active.key !== 'outside'
    setNoticeText(scheduleNotice({ tripName: trip.name, dayLabel: single ? koreanDay(active.dates[0]!) : heading.title, items: dayItems, showDate: !single }))
  }
  // 목록을 옆으로 밀면 앞날·다음 날로 넘긴다(D-91). 앞뒤 날 내용이 옆에 붙어 같이 움직인다(D-92). 끌기 중에는 받지 않는다
  const pickDay = (key: string): void => setParams({ day: key }, { replace: true })
  const prevKey = neighborTabKey(tabs, activeKey, -1)
  const nextKey = neighborTabKey(tabs, activeKey, 1)
  const { areaRef, trackRef, headRef } = useDaySwipe({
    activeKey,
    prevKey,
    nextKey,
    onChange: (key) => pickDay(key),
    blocked: () => itemDrag !== null || drag !== null,
  })
  // 고른 날짜 칩이 칩 줄 가운데 오게 옆으로만 스크롤한다(밀어서 넘긴 날이 칩 줄 밖에 있을 때)
  const tabsRef = useRef<HTMLDivElement>(null)
  const firstTabScroll = useRef(true)
  useEffect(() => {
    const row = tabsRef.current
    const chip = row?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (row == null || chip == null) return
    const rowBox = row.getBoundingClientRect()
    const chipBox = chip.getBoundingClientRect()
    const left = row.scrollLeft + chipBox.left - rowBox.left - (row.clientWidth - chipBox.width) / 2
    row.scrollTo({ left: Math.max(0, left), behavior: firstTabScroll.current ? 'auto' : 'smooth' })
    firstTabScroll.current = false
  }, [activeKey, tabs.length])
  // 가로 일정 카드(D-153). 같은 주소에 기록(state)만 하나 쌓아 뒤로 가기로 닫힌다 (D-95 와 같은 방식)
  const location = useLocation()
  const navigate = useNavigate()
  const deckOpen = (location.state as { deck?: boolean } | null)?.deck === true
  const openDeck = (): void => void navigate({ search: location.search }, { state: { deck: true } })
  const cards = deckOpen ? deckCards(tabs, items) : []
  const newDate = newItemDate(trip, tabs, activeKey, todayIso())
  // 끌기·밀기 안내는 목록 위 글 대신 토스트로 잠깐 보인다(D-137). 앱을 연 뒤 일정이 있는 날을 처음 볼 때 한 번.
  // 다른 알림(저장·되돌리기)이 떠 있으면 그 알림을 덮지 않고 다음 기회로 미룬다
  // 준비 칩은 일정과 성격이 달라 밀어서 수정·삭제와 아래 버튼 줄을 두지 않는다(D-140). 줄을 누르면 고치고, 새 준비 일정은 + 메뉴 '일정'으로
  const isPrep = active?.key === 'prep'
  const guideText = state.status === 'ready' && !isPrep ? scheduleGuide(dayItems.length, tabs.length) : null
  useEffect(() => {
    if (guideText === null || guideShown || currentToast() !== null) return
    guideShown = true
    showToast(guideText, undefined, { ms: SCHEDULE_GUIDE_MS, tone: 'guide' })
  }, [guideText])

  return (
    <>
      <PinnedHero className={`hero hero-schedule hero-tab day-swipe-head ${heroArtClass(trip)}`.trim()} outerRef={headRef}>
        <TripHeader trip={trip} />
        {/* 날짜가 없어 칩이 없어도 칩 줄 자리를 남겨 머리 높이가 다른 여행과 같다 */}
        {tabs.length === 0 && (
          <div className="day-tabs" aria-hidden="true">
            <span className="day-tab-spacer" />
          </div>
        )}
        {tabs.length > 0 && (
          <div role="tablist" aria-label="날짜" className="day-tabs num" ref={tabsRef}>
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={tab.key === activeKey}
                className="day-tab"
                // 하루짜리 칩은 끌고 온 일정을 놓을 자리(D-121). 준비·기간 밖 칩은 날이 여럿이라 받지 않는다
                data-drop-id={tab.dates.length === 1 && tab.key !== 'prep' && tab.key !== 'outside' ? `${DAY_DROP}${tab.dates[0]}` : undefined}
                data-drop-active={itemDrag !== null && itemDrag.over === `${DAY_DROP}${tab.dates[0]}` && itemDrag.item.date !== tab.dates[0] ? true : undefined}
                onClick={() => setParams({ day: tab.key }, { replace: true })}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </PinnedHero>

      <main className="screen-body schedule-body" ref={areaRef as React.RefObject<HTMLElement>}>
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}

        {trip.startDate === undefined && (
          <div className="empty-block">
            <FriendSay>
              <p className="empty-text">여행 날짜가 아직 없어요. 날짜를 정하면 날마다 일정을 넣을 수 있어요.</p>
            </FriendSay>
            <Link to={`/trips/${trip.id}/edit`} className="text-button">
              날짜 정하기
            </Link>
            <PlacesLink tripId={trip.id} date={undefined} count={state.status === 'ready' ? state.data.placeCount : 0} />
          </div>
        )}

        {state.status === 'ready' && heading !== null && (
          <div className="day-track" ref={trackRef as React.RefObject<HTMLDivElement>}>
          {(['prev', 'next'] as const).map((side) => {
            const key = side === 'prev' ? prevKey : nextKey
            const tab = tabs.find((t) => t.key === key)
            return tab === undefined ? null : (
              <DayPeek key={side} side={side} tab={tab} tabs={tabs} items={items} expenses={state.data.expenses} categories={categories} trip={trip} />
            )
          })}
          <section aria-label={heading.title}>
            <DaySummary tab={active!} total={spending !== null && spending.total.count > 0 ? totalText(spending.total, trip.homeCurrency) : null} count={dayItems.length} onOpenDeck={openDeck} />
            {active!.dates[0] === trip.endDate && !isPrep && <TaxFreeLink tripId={trip.id} expenses={state.data.expenses} pendingOnly />}
            {stops.length > 0 && <DayMap stops={stops} missing={missing} tripId={trip.id} focus={mapFocus} />}
            {dayItems.length === 0 ? (
              <FriendSay>
                <p className="empty-text">{isPrep ? '준비 기간 일정이 없어요. + 메뉴의 일정으로 넣어요.' : '이날 일정이 없어요.'}</p>
              </FriendSay>
            ) : (
              <ul className="timeline" ref={timelineRef}>
                {dayItems.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    tripId={trip.id}
                    showDate={active!.dates.length !== 1}
                    expenses={spending?.byItem.get(item.id) ?? []}
                    categories={categories}
                    homeCurrency={trip.homeCurrency}
                    dropActive={drag?.over === item.id}
                    dropSide={dropSide(item)}
                    timeOff={timesOff.has(item.id)}
                    pinNumber={pinNumbers.get(item.id)}
                    // 준비 칩은 밀어서 수정이 없어 누르면 늘 고치기로 간다(D-140)
                    onShowOnMap={!isPrep && pinNumbers.has(item.id) ? () => showOnMap(item.id) : undefined}
                    onDelete={isPrep ? undefined : () => removeItem(item)}
                    dragProps={bindItem(item)}
                    swipeProps={isPrep ? undefined : rowSwipe.bind(item.id)}
                    onRevealActions={isPrep ? undefined : () => rowSwipe.setOpenId(item.id)}
                  />
                ))}
              </ul>
            )}
            {spending !== null && spending.unassigned.length > 0 && (
              <div className="unassigned">
                <div className="unassigned-head">
                  <span>
                    미배정 <span className="sub">· 길게 눌러 일정 위에 놓으세요</span>
                  </span>
                  <span className="num">{totalText(sumSpending(spending.unassigned), trip.homeCurrency)}</span>
                </div>
                <ul className="expense-list">
                  {spending.unassigned.map((e) => (
                    <ExpenseRow key={e.id} expense={e} categories={categories} tripId={trip.id} homeCurrency={trip.homeCurrency} showTime dragProps={bind(e)} />
                  ))}
                </ul>
              </div>
            )}
            {orderError !== null && (
              <div className="notice" role="alert">
                순서를 바꾸지 못했어요. {orderError}
              </div>
            )}
            {deleteError !== null && (
              <div className="notice" role="alert">
                {deleteError}
              </div>
            )}
            {moveError !== null && (
              <div className="notice" role="alert">
                일정에 붙이지 못했어요. {moveError}
              </div>
            )}
            {!isPrep && (
            <div className="day-actions">
              {newDate !== undefined && (
                <Link to={`/trips/${trip.id}/schedule/new?date=${newDate}`} className="text-button add-item">
                  <Icon name="plus" size={18} /> 일정 추가
                </Link>
              )}
              <PlacesLink tripId={trip.id} date={newDate} count={state.data.placeCount} />
              <Link to={`/trips/${trip.id}/schedule/import`} className="text-button add-item">
                <Icon name="list" size={18} /> 일정 가져오기
              </Link>
              {canNotice && (
                <button type="button" className="text-button add-item" onClick={openNotice}>
                  <Icon name="send" size={18} /> 일행에게 알리기
                </button>
              )}
            </div>
            )}
          </section>
          </div>
        )}
      </main>
      {cards.length > 0 && <ScheduleDeck trip={trip} cards={cards} start={startCard(cards, active?.dates[0] ?? null, todayIso(), nowLocal().slice(11))} onClose={() => void navigate(-1)} />}
      {noticeText !== null && <NoticeDialog initialText={noticeText} onClose={() => setNoticeText(null)} />}
      {itemDrag !== null && (
        <DragGhost item={itemDrag.item} x={itemDrag.x} y={itemDrag.y} toDate={itemDrag.over?.startsWith(DAY_DROP) === true ? itemDrag.over.slice(DAY_DROP.length) : null} />
      )}
      {drag !== null && (
        <div className="drag-ghost num" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          {expenseLabel(drag.item, categories)} · {formatMoney(drag.item.amount, drag.item.currency)}
        </div>
      )}
    </>
  )
}
