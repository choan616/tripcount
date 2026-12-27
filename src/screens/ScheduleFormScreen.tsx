// S4 일정 편집 — 날짜, 시작·종료 시간(앱 안 휠, D-96), 이름, 장소, 위치(좌표), 교통편, 알아 둘 것, 메모. 장소가 있으면 '지도에서 보기'로 구글 지도를 연다. 이 여행에서 쓴 위치를 불러올 수 있다 (F-03·27, v1-2, D-80).
// 같은 화면이 날짜·시간 없이 찜한 장소를 고치고, 모아 둔 장소를 일정으로 옮긴다 (D-133). 위치 칸 '찜한 장소'로 그 페이지에 가서 골라 오고, 저장할 때 자주 가는 곳으로 찜할 수 있다 (D-138)
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { openTripCountDB } from '../db/index.ts'
import { deletePlace, listPlaces, savePlace } from '../db/places.ts'
import type { SavedPlace, ScheduleItem } from '../db/schema.ts'
import { deleteScheduleItem, listScheduleItems, saveScheduleItem } from '../db/trips.ts'
import { areaView, countryView, searchArea, tripPoints } from '../map/route.ts'
import { parseMapPaste } from '../map/queryVariants.ts'
import { placeSearchUrl } from '../maps.ts'
import { defaultClock } from '../schedule/clock.ts'
import { dayTabs, newItemDate } from '../schedule/days.ts'
import { nowLocal, todayIso } from '../trip/dates.ts'
import { clearTime, formToItem, itemToForm, validateScheduleForm, type ScheduleForm, type ScheduleFormErrors } from '../schedule/form.ts'
import { formToPlace, formToRepeatPlace, hasSameRepeat, pickIntoForm, placeAfterDelete, placeToForm, placeToScheduleForm, validatePlaceForm } from '../schedule/savedPlace.ts'
import { clearPendingPick, peekPendingPick, readDraft, type ScheduleDraft } from '../schedule/pickReturn.ts'
import { heroArtClass } from '../trip/theme.ts'
import { askConfirm } from '../ui/confirm.ts'
import { Icon } from '../ui/icons.tsx'
import TimeField from '../ui/TimeField.tsx'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { showToast } from '../ui/toast.ts'
import { useBack } from '../ui/useBack.ts'
import { useLoad } from '../ui/useLoad.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'
import { LocationField } from './LocationField.tsx'
import { useTrip } from './TripShell.tsx'

function FieldError({ id, text }: { id: string; text: string | undefined }): React.JSX.Element | null {
  return text === undefined ? null : (
    <p id={id} className="field-error" role="alert">
      {text}
    </p>
  )
}

/** 일정을 고치거나(모아 둔 장소에서 옮겨 오는 것 포함), 날짜 없는 가고 싶은 곳을 고친다 (D-133) */
type Mode = { kind: 'schedule'; existing: ScheduleItem | null; fromPlace: SavedPlace | null } | { kind: 'place'; existing: SavedPlace | null }

function initialForm(mode: Mode, defaultDate: string): ScheduleForm {
  const blank: ScheduleForm = { date: defaultDate, startTime: '', endTime: '', title: '', place: '', transit: '', tips: '', memo: '', coords: null }
  if (mode.kind === 'place') return mode.existing === null ? { ...blank, date: '' } : { ...blank, ...placeToForm(mode.existing), date: '' }
  if (mode.existing !== null) return itemToForm(mode.existing)
  return mode.fromPlace !== null ? placeToScheduleForm(mode.fromPlace, defaultDate) : blank
}

function Editor({
  mode,
  defaultDate,
  items,
  places = [],
  draft = null,
  pickedNow = null,
}: {
  mode: Mode
  defaultDate: string
  items: readonly ScheduleItem[]
  /** 찜한 장소(D-138) — 저장 때 같은 자주 가는 곳이 있는지 보고, 돌아온 고르기를 찾는다. 장소 편집 화면은 비운다 */
  places?: readonly SavedPlace[]
  /** 찜한 장소 페이지로 떠나기 전 기록에 담아 둔 적던 내용 */
  draft?: ScheduleDraft | null
  /** 찜한 장소 페이지에서 방금 고르고 돌아온 장소 */
  pickedNow?: SavedPlace | null
}): React.JSX.Element {
  const { trip } = useTrip()
  const navigate = useNavigate()
  const isPlace = mode.kind === 'place'
  const existing = mode.kind === 'schedule' ? mode.existing : null
  /** 모음 화면 '일정에 넣기'로 왔으면 그 장소. 위치 칸 '찜한 장소'에서 고른 장소도 여기 든다(D-138) */
  const [picked, setPicked] = useState<SavedPlace | null>(() => {
    if (mode.kind !== 'schedule') return null
    if (pickedNow !== null) return pickedNow
    if (draft !== null) return places.find((p) => p.id === draft.pickedId) ?? null
    // 찜한 장소에서 넣은 일정을 고치면 그 장소와 이어진 채로 연다 (D-142)
    if (mode.existing?.savedPlaceId !== undefined) return places.find((p) => p.id === mode.existing!.savedPlaceId) ?? null
    return mode.fromPlace
  })
  /** 이번에 새로 이어 '일정에 넣은 곳'으로 옮길 가고 싶은 곳. 자주 가는 곳은 가고 싶은 곳에 남는다(D-138·142) */
  const fromPlace = picked !== null && picked.repeat !== true && picked.id !== existing?.savedPlaceId ? picked : null
  /** 뒤로 가기·제목은 들어온 길을 따른다 — 찜한 장소에서 골랐어도 일정 화면에서 왔으면 일정 화면으로 */
  const cameFromPlaces = mode.kind === 'schedule' && mode.fromPlace !== null
  // 찜한 장소에서 골라 돌아왔으면 적던 내용에 장소·위치를 채우고, 일정 이름·메모는 비었을 때만 채운다. 날짜·시간은 그대로 (D-138)
  const [form, setForm] = useState<ScheduleForm>(() => {
    const base = draft?.form ?? initialForm(mode, defaultDate)
    return pickedNow !== null ? pickIntoForm(base, pickedNow) : base
  })
  /** 일정을 저장하며 자주 가는 곳으로 찜하기(D-138). 장소 편집 화면에서는 이 장소가 자주 가는 곳인지 */
  const [repeat, setRepeat] = useState(draft?.repeat ?? (mode.kind === 'place' && mode.existing?.repeat === true))
  const pickedRepeat = picked?.repeat === true
  const location = useLocation()
  // 찜한 장소 페이지로 간다. 돌아오면(고르기·뒤로) 이 기록에서 적던 내용을 다시 채운다 (D-138)
  const openSaved = (): void => {
    const keep: ScheduleDraft = { form, repeat, pickedId: picked?.id ?? null }
    void navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: { scheduleDraft: keep } })
    void navigate(`/trips/${trip.id}/schedule/places?pick=1${form.date === '' ? '' : `&date=${form.date}`}`)
  }
  const [errors, setErrors] = useState<ScheduleFormErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const set = <K extends keyof ScheduleForm>(key: K, value: ScheduleForm[K]): void => setForm((f) => ({ ...f, [key]: value }))
  const backToDay = (date: string): void => {
    void navigate(`/trips/${trip.id}/schedule?day=${date}`, { replace: true })
  }
  // 장소 모음은 일정 화면에서 보던 날을 들고 다닌다 — 일정에 넣을 때 그날로 연다
  const placesPath = `/trips/${trip.id}/schedule/places${defaultDate === '' ? '' : `?date=${defaultDate}`}`
  const back = useBack(isPlace || cameFromPlaces ? placesPath : `/trips/${trip.id}/schedule?day=${existing?.date ?? defaultDate}`)
  const nearby = tripPoints(items, form.date, existing?.id ?? null)
  /** 장소 칸에 지도 주소를 붙였을 때 한 줄 안내 (D-130) */
  const [pasteNote, setPasteNote] = useState<string | null>(null)

  async function save(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    if (mode.kind === 'place') {
      await savePlaceForm(mode.existing)
      return
    }
    const found = validateScheduleForm(form)
    setErrors(found)
    setSaveError(null)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      // 순서는 saveScheduleItem 이 정한다 — 날짜·시작 시간이 바뀌면 그날 시간 순서 자리로 (D-55)
      const item = formToItem(form, { id: existing?.id ?? crypto.randomUUID(), tripId: trip.id, order: existing?.order ?? 0 }, existing ?? undefined)
      // 찜한 장소에서 넣었거나 골랐으면 그 장소를 가리킨다 — 찜한 장소 화면 '일정에 넣은 곳'에 보인다 (D-142)
      if (picked !== null) item.savedPlaceId = picked.id
      // 자주 가는 곳으로 찜하기 — 이미 같은 곳이 있으면 더하지 않는다 (D-138)
      const candidate = repeat && !pickedRepeat ? formToRepeatPlace(form, { id: crypto.randomUUID(), tripId: trip.id, createdAt: nowLocal() }) : null
      const newPlace = candidate !== null && !hasSameRepeat(places, candidate) ? candidate : undefined
      await saveScheduleItem(await openTripCountDB(), item, existing, newPlace)
      if (newPlace !== undefined) showToast(`'${newPlace.title}'을 자주 가는 곳에 찜했어요`)
      else if (fromPlace !== null) showToast('가고 싶은 곳에서 일정으로 옮겼어요')
      backToDay(item.date)
    } catch (e) {
      setSaveError(errorMessage(e))
      setBusy(false)
    }
  }

  async function savePlaceForm(before: SavedPlace | null): Promise<void> {
    const found = validatePlaceForm(form)
    setErrors(found)
    setSaveError(null)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      const place = formToPlace(form, { id: before?.id ?? crypto.randomUUID(), tripId: trip.id, order: before?.order ?? 0, createdAt: before?.createdAt ?? nowLocal() }, repeat)
      await savePlace(await openTripCountDB(), place, before === null)
      // 모음에서 왔으니 그 화면으로 되돌아간다. 바꿔 넣기(replace)를 하면 모음 화면이 두 겹 쌓인다
      back()
    } catch (e) {
      setSaveError(errorMessage(e))
      setBusy(false)
    }
  }

  async function removePlace(place: SavedPlace): Promise<void> {
    const ok = await askConfirm({ title: `'${place.title}' 장소를 지울까요?`, message: '일정에 넣은 적이 있다면 그 일정은 그대로 남아요.', confirmLabel: '지우기' })
    if (!ok) return
    setBusy(true)
    try {
      await deletePlace(await openTripCountDB(), place.id)
      // 모음에서 왔으니 그 화면으로 되돌아간다. 바꿔 넣기(replace)를 하면 모음 화면이 두 겹 쌓인다
      back()
    } catch (e) {
      setSaveError(errorMessage(e))
      setBusy(false)
    }
  }

  async function remove(): Promise<void> {
    if (existing === null) return
    const moves = placeAfterDelete(existing, items, places) !== 'none'
    const ok = await askConfirm({ title: `'${existing.title}' 일정을 지울까요?`, message: `${moves ? '장소는 찜한 장소로 옮겨요. ' : ''}이 일정에 붙은 지출은 지워지지 않고 미배정으로 돌아가요.`, confirmLabel: '지우기' })
    if (!ok) return
    setBusy(true)
    try {
      const { moved } = await deleteScheduleItem(await openTripCountDB(), existing, { id: crypto.randomUUID(), createdAt: nowLocal() })
      if (moved) showToast('찜한 장소로 옮겼어요')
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
      <PinnedHero className={`hero hero-entry ${heroArtClass(trip)}`.trim()}>
        <header className="hero-bar">
          <button type="button" className="icon-button" aria-label="뒤로" onClick={back}>
            <Icon name="back" />
          </button>
          <h1 className="screen-title">
            {mode.kind === 'place' ? (mode.existing === null ? '찜한 장소 추가' : '찜한 장소 고치기') : cameFromPlaces ? '일정에 넣기' : existing === null ? '일정 추가' : '일정 편집'}
          </h1>
          <span className="icon-button-spacer" />
        </header>
      </PinnedHero>

      <main className="screen-body form">
        <label className="field">
          <span className="field-label">{isPlace ? '장소 이름' : '일정 이름'}</span>
          <input
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder={isPlace ? '포트타워 야경' : '점심 · 도톤보리'}
            maxLength={60}
            autoFocus={mode.existing === null && !cameFromPlaces}
            {...described('title')}
          />
          <FieldError id="err-title" text={errors.title} />
        </label>

        {/* 가고 싶은 곳은 날짜·시간 없이 모은다. 일정에 넣을 때 정한다 (D-133) */}
        {!isPlace && (
          <>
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
              {/* 시간은 앱 안 휠로 고른다 — 브라우저마다 시간 고르기 창이 달랐다 (D-96). ×는 label 밖에 둔다 (D-89) */}
              {(['startTime', 'endTime'] as const).map((key) => (
                <div className="field" key={key}>
                  <label className="field-label" htmlFor={`schedule-${key}`}>
                    {key === 'startTime' ? '시작' : '끝'}
                  </label>
                  <span className="time-input">
                    <TimeField
                      id={`schedule-${key}`}
                      label={key === 'startTime' ? '시작 시간' : '끝 시간'}
                      value={form[key]}
                      fallback={defaultClock(key, form.startTime)}
                      onChange={(v) => set(key, v)}
                      {...described(key)}
                    />
                    {form[key] !== '' && (
                      <button
                        type="button"
                        className="time-clear"
                        aria-label={key === 'startTime' ? '시작 시간 지우기' : '끝 시간 지우기'}
                        onClick={() => setForm((f) => clearTime(f, key))}
                      >
                        <Icon name="close" size={18} />
                      </button>
                    )}
                  </span>
                  <FieldError id={`err-${key}`} text={errors[key]} />
                </div>
              ))}
            </div>
          </>
        )}

        <label className="field">
          <span className="field-label">장소 (선택)</span>
          <input
            value={form.place}
            onChange={(e) => set('place', e.target.value)}
            // 구글 지도 긴 주소를 붙이면 100자에서 잘리기 전에 좌표를 꺼내고, 주소 속 장소 이름으로 칸을 채운다 (D-128)
            onPaste={(e) => {
              // 붙여넣기 이벤트에 실려 오는 글만 읽는다 — 클립보드를 따로 읽지 않아 권한 창이 뜨지 않는다 (D-130)
              const got = parseMapPaste(e.clipboardData.getData('text/plain') || e.clipboardData.getData('text') || e.clipboardData.getData('text/uri-list'))
              setPasteNote(null)
              if (got === null) return
              e.preventDefault()
              if (got.kind === 'coords') {
                setForm((f) => ({ ...f, coords: got.coords, place: got.name ?? f.place }))
                setPasteNote(got.name === null ? `위치를 넣었어요. 장소 이름은 직접 적어 주세요. (받은 주소: ${got.url})` : '구글 지도 주소에서 위치를 넣었어요.')
              } else if (got.kind === 'noPlace') {
                // 검색 화면 주소의 '@'는 보던 화면 가운데라 위치로 쓰지 않는다 (D-131)
                if (got.name !== null) setForm((f) => ({ ...f, place: got.name ?? f.place }))
                setPasteNote(`위치가 없는 주소예요. 구글 지도에서 장소를 연 뒤 복사해 주세요. (받은 주소: ${got.url})`)
              } else {
                // 단축 링크는 칸에 넣지 않는다(100자에서 잘린 링크가 장소 이름으로 남음). 같이 복사된 이름만 넣는다
                if (got.name !== null) setForm((f) => ({ ...f, place: got.name ?? f.place }))
                setPasteNote('짧은 링크는 위치를 못 읽어요. 사파리에서 열어 주소창의 긴 주소를 붙여 넣어 주세요.')
              }
            }}
            placeholder="오사카성 또는 구글 지도 주소"
            maxLength={100}
          />
        </label>
        {pasteNote !== null && (
          <p className="field-hint" role="status">
            {pasteNote}
          </p>
        )}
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
          // 지도에서 고르기는 이 여행에서 찍은 곳(같은 날 먼저) 둘레에서 열고, 찍은 곳이 없을 때만 나라 전체에서 연다 (D-125)
          fallbackView={areaView(nearby) ?? countryView(trip.countries)}
          near={searchArea(nearby)}
          onOpenSaved={isPlace ? undefined : openSaved}
        />

        {fromPlace !== null && (
          <p className="field-hint place-pick-note" role="status">
            넣으면 '일정에 넣은 곳'으로 옮겨요.{' '}
            <button type="button" className="text-button" onClick={() => setPicked(null)}>
              가고 싶은 곳에 남기기
            </button>
          </p>
        )}
        {/* 호텔처럼 여러 번 갈 곳은 저장하며 찜해 두고 찜한 장소에서 다시 고른다. 장소 편집 화면에서는 자주 가는 곳인지 고른다 (D-138) */}
        {(isPlace || !pickedRepeat) && (
          <label className="check-row">
            <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
            <span>
              {isPlace ? '자주 가는 곳' : '자주 가는 곳으로 찜하기'} <span className="sub">{isPlace ? '일정에 넣어도 남아요' : '호텔처럼 여러 번 가는 곳'}</span>
            </span>
          </label>
        )}

        {/* 가로 카드(D-153)에 따로 크게 보인다. 찜한 장소는 그날 동선이 없어 메모만 둔다 */}
        {!isPlace && (
          <>
            <label className="field">
              <span className="field-label">교통편 (선택)</span>
              <textarea value={form.transit} onChange={(e) => set('transit', e.target.value)} rows={2} maxLength={200} placeholder="산노미야역에서 시티 루프 버스" />
            </label>
            <label className="field">
              <span className="field-label">알아 둘 것 (선택)</span>
              <textarea value={form.tips} onChange={(e) => set('tips', e.target.value)} rows={2} maxLength={300} placeholder="화요일 휴무, 현금만" />
            </label>
          </>
        )}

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
        {mode.kind === 'place' && mode.existing !== null && (
          <button type="button" className="danger-button" onClick={() => void removePlace(mode.existing!)} disabled={busy}>
            장소 지우기
          </button>
        )}
      </main>

      <footer className="screen-footer">
        <button type="submit" className="primary-button" disabled={busy}>
          {cameFromPlaces ? '일정에 넣기' : '저장'}
        </button>
      </footer>
    </form>
  )
}

export default function ScheduleFormScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const { itemId } = useParams()
  const [params] = useSearchParams()
  const from = params.get('from')
  const location = useLocation()
  // 찜한 장소 페이지에서 돌아왔으면 기록 속 적던 내용과 방금 고른 장소 (D-138)
  const [draft] = useState(() => readDraft(location.state))
  const [pickedId] = useState(() => peekPendingPick())
  useEffect(() => clearPendingPick(), [])
  // 찜한 장소를 읽어 위치 칸 '찜한 장소'에서 고르게 한다(D-138)
  const [state] = useLoad(
    async (db) => ({ items: await listScheduleItems(db, trip.id), places: await listPlaces(db, trip.id) }),
    [trip.id, itemId, from],
  )

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <LoadError error={state.error} />

  const existing = itemId === undefined ? null : (state.data.items.find((i) => i.id === itemId) ?? null)
  if (itemId !== undefined && existing === null) {
    return (
      <main className="screen-body">
        <p>일정을 찾지 못했어요. 지워졌을 수 있어요.</p>
      </main>
    )
  }
  // 모아 둔 장소에서 왔다(D-133). 그사이 동행자가 넣거나 지웠으면 빈 새 일정으로 연다
  const fromPlace = itemId === undefined && from !== null ? (state.data.places.find((p) => p.id === from) ?? null) : null
  // 날짜를 주면 그날, + 메뉴에서 왔으면 보던 날짜 칩(day)의 날, 둘 다 없으면 일정 탭이 처음 여는 날 (D-137)
  const asked = params.get('date') ?? newItemDate(trip, dayTabs(trip, state.data.items), params.get('day'), todayIso())
  return (
    <Editor
      key={itemId ?? from ?? 'new'}
      mode={{ kind: 'schedule', existing, fromPlace }}
      defaultDate={asked ?? ''}
      items={state.data.items}
      places={state.data.places}
      draft={draft}
      pickedNow={pickedId === null ? null : (state.data.places.find((p) => p.id === pickedId) ?? null)}
    />
  )
}

/** 가고 싶은 곳 추가·고치기 (D-133). 일정 편집 화면을 날짜·시간 없이 쓴다 */
export function PlaceFormScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const { placeId } = useParams()
  const [params] = useSearchParams()
  const [state] = useLoad(async (db) => ({ items: await listScheduleItems(db, trip.id), places: await listPlaces(db, trip.id) }), [trip.id, placeId])

  if (state.status === 'loading') return <Loading />
  if (state.status === 'error') return <LoadError error={state.error} />

  const existing = placeId === undefined ? null : (state.data.places.find((p) => p.id === placeId) ?? null)
  if (placeId !== undefined && existing === null) {
    return (
      <main className="screen-body">
        <p>장소를 찾지 못했어요. 일정에 넣었거나 지워졌을 수 있어요.</p>
      </main>
    )
  }
  return <Editor key={placeId ?? 'new'} mode={{ kind: 'place', existing }} defaultDate={params.get('date') ?? ''} items={state.data.items} />
}
