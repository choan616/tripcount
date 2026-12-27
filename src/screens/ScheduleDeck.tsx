// 가로 일정 카드(D-153) — 여행일 일정을 순서대로 큰 카드 한 장씩 본다. 앞면은 시간·행선지·개요(메모)·교통편·지도, 누르면 뒤집혀 뒷면에 교통편·알아 둘 것·자세한 설명(메모).
// 옆으로 밀어 다음 행선지로 가고 하루 끝에서는 다음 날로 이어진다. 아이폰은 가로 고정이 안 돼 세로로 든 폰에서는 CSS 가 돌려 그린다
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import type { ScheduleItem, Trip } from '../db/schema.ts'
import { readyCardMap, requestCardMap } from '../map/cardMaps.ts'
import { hasCoords } from '../map/route.ts'
import type { DeckCard } from '../schedule/deck.ts'
import { dayOfTrip, formatMonthDay, weekdayKo } from '../trip/dates.ts'
import { Icon } from '../ui/icons.tsx'
import { useDeckSwipe } from '../ui/useDeckSwipe.ts'

/** 이보다 긴 이름은 글자를 줄이고(1), 더 길어 두 줄이 될 이름(2)이면 개요도 한 줄로 줄인다 */
const LONG_TITLE = 11
const TWO_LINE_TITLE = 15
/** 하루 일정이 이보다 많으면 점 대신 '4/15' 로 적는다 */
const MAX_DOTS = 10
/** 넘어간 카드를 앞면으로 돌려놓기까지(screens.css 의 카드 미끄러짐보다 조금 길게) */
const UNFLIP_MS = 340

function timeText(item: ScheduleItem): string {
  if (item.startTime === undefined) return ''
  return item.endTime === undefined ? item.startTime : `${item.startTime} – ${item.endTime}`
}

function CardMap({ lat, lng, pin }: { lat: number; lng: number; pin: number | undefined }): React.JSX.Element {
  const [url, setUrl] = useState(() => readyCardMap(lat, lng))
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    void requestCardMap(lat, lng, true).then((u) => {
      if (!live) return
      setUrl(u)
      setFailed(u === null)
    })
    return () => {
      live = false
    }
  }, [lat, lng])
  return (
    <div className="deck-map">
      {url !== null && <img src={url} alt="" draggable={false} />}
      {failed && <span className="deck-map-note">지도를 받지 못했어요</span>}
      <span className="deck-map-pin">
        <span className="num">{pin}</span>
      </span>
      <span className="deck-map-credit">OpenFreeMap © OpenMapTiles © OpenStreetMap</span>
    </div>
  )
}

export function DeckFront({ card }: { card: DeckCard }): React.JSX.Element {
  const { item, pin } = card
  const time = timeText(item)
  return (
    <div className="deck-face deck-front">
      <div className="deck-text">
        {(time !== '' || pin !== undefined) && (
          <div className="deck-time num">
            {pin !== undefined && <span className="map-pin map-pin-inline deck-pin">{pin}</span>}
            {time}
          </div>
        )}
        <h2 className="deck-title" data-long={item.title.length > TWO_LINE_TITLE ? 2 : item.title.length > LONG_TITLE ? 1 : undefined}>
          {item.title}
        </h2>
        {item.place !== undefined && <div className="deck-place">{item.place}</div>}
        {item.memo !== undefined && <div className="deck-memo">{item.memo}</div>}
        {item.transit !== undefined && (
          <div className="deck-transit">
            <Icon name="route" size={22} />
            <span>{item.transit}</span>
          </div>
        )}
      </div>
      {hasCoords(item) && <CardMap lat={item.lat} lng={item.lng} pin={pin} />}
      <button type="button" className="deck-flip">
        <Icon name="sync" size={17} /> 자세히
      </button>
    </div>
  )
}

export function DeckBack({ card, tripId }: { card: DeckCard; tripId: string }): React.JSX.Element {
  const { item, pin } = card
  const time = timeText(item)
  const guide = item.transit !== undefined || item.tips !== undefined
  return (
    <div className="deck-face deck-back">
      <div className="deck-back-head">
        {pin !== undefined && <span className="map-pin map-pin-inline deck-pin num">{pin}</span>}
        <span className="deck-back-title">{item.title}</span>
        {time !== '' && <span className="deck-back-time num">{time}</span>}
      </div>
      <div className="deck-back-body">
        {guide && (
          <div>
            {item.transit !== undefined && (
              <section>
                <h3>
                  <Icon name="route" size={18} /> 교통편
                </h3>
                <p>{item.transit}</p>
              </section>
            )}
            {item.tips !== undefined && (
              <section className="deck-tips">
                <h3>
                  <Icon name="checklist" size={18} /> 알아 둘 것
                </h3>
                <p>{item.tips}</p>
              </section>
            )}
          </div>
        )}
        {item.memo !== undefined && (
          <div>
            <section>
              <h3>
                <Icon name="list" size={18} /> 자세한 설명
              </h3>
              <p>{item.memo}</p>
            </section>
          </div>
        )}
        {!guide && item.memo === undefined && (
          <div>
            <p className="deck-empty">아직 적은 내용이 없어요. 교통편, 알아 둘 것, 메모를 적으면 여기에 보여요.</p>
            <Link to={`/trips/${tripId}/schedule/${item.id}`} className="text-button" onClick={(e) => e.stopPropagation()}>
              <Icon name="edit" size={18} /> 일정에 적기
            </Link>
          </div>
        )}
      </div>
      <button type="button" className="deck-flip">
        <Icon name="sync" size={17} /> {hasCoords(item) ? '지도' : '앞면'}
      </button>
    </div>
  )
}

export function ScheduleDeck({ trip, cards, start, onClose }: { trip: Trip; cards: readonly DeckCard[]; start: number; onClose: () => void }): React.JSX.Element {
  // 보고 있는 카드는 일정 id 로 기억한다 — 동행자와 맞추며 일정이 늘거나 줄어도 보던 카드에 머문다
  const [currentId, setCurrentId] = useState(() => cards[start]!.item.id)
  const [flippedId, setFlippedId] = useState<string | null>(null)
  const found = cards.findIndex((c) => c.item.id === currentId)
  const index = found < 0 ? Math.min(start, cards.length - 1) : found
  const card = cards[index]!
  const next = cards[index + 1]

  const step = (by: -1 | 1): void => {
    const to = cards[index + by]
    if (to === undefined) return
    setCurrentId(to.item.id)
    // 넘긴 카드는 화면 밖으로 나간 뒤 앞면으로 돌려 둔다
    const left = card.item.id
    window.setTimeout(() => setFlippedId((id) => (id === left ? null : id)), UNFLIP_MS)
  }
  const flip = (): void => setFlippedId((id) => (id === card.item.id ? null : card.item.id))
  const trackRef = useDeckSwipe({ canPrev: index > 0, canNext: next !== undefined, onStep: step })

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'ArrowRight') step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // 여행지에서 비행기 모드여도 보이게, 열면 나머지 카드 지도도 뒤에서 차례로 담아 둔다
  useEffect(() => {
    for (const { item } of cards) if (hasCoords(item)) void requestCardMap(item.lat, item.lng, false)
  }, [])

  const day = dayOfTrip(trip, card.item.date)
  return createPortal(
    <div className="deck" role="dialog" aria-modal="true" aria-label="일정 카드">
      <div className="deck-stage">
        <header className="deck-bar">
          <button type="button" className="icon-button" aria-label="닫기" onClick={onClose}>
            <Icon name="close" size={26} />
          </button>
          <span className="deck-day num">
            {formatMonthDay(card.item.date)} {weekdayKo(card.item.date)}
            {day !== null && ` · Day ${day}`}
          </span>
          {card.dayCount > MAX_DOTS ? (
            <span className="deck-count num">
              {card.indexInDay + 1}/{card.dayCount}
            </span>
          ) : (
            <span className="deck-dots" role="img" aria-label={`이날 일정 ${card.dayCount}개 중 ${card.indexInDay + 1}번째`}>
              {Array.from({ length: card.dayCount }, (_, i) => (
                <i key={i} data-on={i === card.indexInDay || undefined} />
              ))}
            </span>
          )}
          {next !== undefined && (
            <button type="button" className="deck-next num" onClick={() => step(1)}>
              <span className="deck-next-label">다음</span>
              <span className="deck-next-title">
                {next.item.date === card.item.date ? next.item.startTime : formatMonthDay(next.item.date)} {next.item.title}
              </span>
              <Icon name="forward" size={20} />
            </button>
          )}
        </header>
        <div className="deck-track" ref={trackRef}>
          {cards.map((c, i) => {
            const rel = i - index
            if (Math.abs(rel) > 1) return null
            const flipped = flippedId === c.item.id
            return (
              <article key={c.item.id} className="deck-card" style={{ '--rel': rel } as React.CSSProperties} aria-label={c.item.title} inert={rel !== 0} onClick={flip}>
                <div className="deck-card-inner" data-flipped={flipped || undefined}>
                  <div inert={flipped}>
                    <DeckFront card={c} />
                  </div>
                  <div inert={!flipped}>
                    <DeckBack card={c} tripId={trip.id} />
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </div>,
    document.body,
  )
}
