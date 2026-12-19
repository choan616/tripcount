// 일정 가져오기 — 받은 일정 글(JSON)을 붙여 넣고 날짜별 미리보기로 확인한 뒤 이 여행 일정에 더하거나 고친다. 지우지 않는다 (F-03, D-90)
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { openTripCountDB } from '../db/index.ts'
import type { ScheduleItem } from '../db/schema.ts'
import { importScheduleItems, listScheduleItems } from '../db/trips.ts'
import { parseImport, planImport, type ImportEntry, type ImportPlan, type PlanKind } from '../schedule/import.ts'
import { formatMonthDay, weekdayKo } from '../trip/dates.ts'
import { heroArtClass } from '../trip/theme.ts'
import { Icon } from '../ui/icons.tsx'
import { errorMessage } from '../ui/Status.tsx'
import { showToast } from '../ui/toast.ts'
import { useBack } from '../ui/useBack.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'
import { useTrip } from './TripShell.tsx'

const KIND_LABEL: Record<PlanKind, string> = { add: '새로', update: '고침', same: '그대로' }
const newId = (): string => crypto.randomUUID()

function timeText(item: ScheduleItem): string {
  if (item.startTime === undefined) return ''
  return item.endTime === undefined ? item.startTime : `${item.startTime}–${item.endTime}`
}

function Preview({ plan }: { plan: ImportPlan }): React.JSX.Element {
  const days = new Map<string, ImportPlan['rows']>()
  for (const row of plan.rows) days.set(row.item.date, [...(days.get(row.item.date) ?? []), row])
  return (
    <>
      {[...days.entries()].map(([date, rows]) => (
        <section key={date} className="import-day">
          <h2 className="section-title">
            {formatMonthDay(date)} ({weekdayKo(date)})
          </h2>
          <ul className="import-list">
            {rows.map((row) => (
              <li key={row.item.id} className={`import-row import-${row.kind}`}>
                <span className="import-kind">{KIND_LABEL[row.kind]}</span>
                <span className="import-time">{timeText(row.item)}</span>
                <span className="import-title">
                  {row.item.title}
                  {row.item.place !== undefined && <span className="import-place">{row.item.place}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  )
}

export default function ScheduleImportScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const navigate = useNavigate()
  const back = useBack(`/trips/${trip.id}/schedule`)
  const [text, setText] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [ready, setReady] = useState<{ entries: ImportEntry[]; plan: ImportPlan } | null>(null)
  const [busy, setBusy] = useState(false)

  async function read(): Promise<void> {
    setErrors([])
    const parsed = parseImport(text, { min: trip.prepStartDate ?? trip.startDate, max: trip.endDate })
    if (!parsed.ok) {
      setErrors(parsed.errors)
      return
    }
    setBusy(true)
    try {
      // 미리보기용 계획. 새 일정 id 는 미리보기에서만 쓰고, 넣을 때 다시 만든다
      const existing = await listScheduleItems(await openTripCountDB(), trip.id)
      setReady({ entries: parsed.entries, plan: planImport(existing, parsed.entries, trip.id, newId) })
    } catch (e) {
      setErrors([errorMessage(e)])
    } finally {
      setBusy(false)
    }
  }

  async function apply(): Promise<void> {
    if (ready === null) return
    setBusy(true)
    try {
      const plan = await importScheduleItems(await openTripCountDB(), trip.id, ready.entries, newId)
      showToast(`일정 ${plan.adds}개를 더하고 ${plan.updates}개를 고쳤어요`)
      const first = ready.entries[0]?.date
      void navigate(`/trips/${trip.id}/schedule${first === undefined ? '' : `?day=${first}`}`, { replace: true })
    } catch (e) {
      setErrors([errorMessage(e)])
      setBusy(false)
    }
  }

  const changes = ready === null ? 0 : ready.plan.adds + ready.plan.updates

  return (
    <div className="screen-fill">
      <PinnedHero className={`hero hero-entry ${heroArtClass(trip)}`.trim()}>
        <header className="hero-bar">
          <button type="button" className="icon-button" aria-label="뒤로" onClick={ready === null ? back : () => setReady(null)}>
            <Icon name="back" />
          </button>
          <h1 className="screen-title">일정 가져오기</h1>
          <span className="icon-button-spacer" />
        </header>
      </PinnedHero>

      <main className="screen-body form">
        {ready === null ? (
          <label className="field">
            <span className="field-label">받은 일정 글</span>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} placeholder='{"format":"tripcount-schedule","items":[…]}' spellCheck={false} />
            <span className="field-hint">같은 일정은 고치고 없는 일정은 더해요. 지우는 일정은 없어요.</span>
          </label>
        ) : (
          <>
            <p className="field-hint">
              새로 {ready.plan.adds}개, 고침 {ready.plan.updates}개. 가져오기에 없는 일정은 그날 뒤쪽에 그대로 남아요.
            </p>
            <Preview plan={ready.plan} />
          </>
        )}

        {errors.length > 0 && (
          <div className="notice import-errors" role="alert">
            <ul>
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
      </main>

      <footer className="screen-footer">
        {ready === null ? (
          <button type="button" className="primary-button" disabled={busy || text.trim() === ''} onClick={() => void read()}>
            미리보기
          </button>
        ) : (
          <button type="button" className="primary-button" disabled={busy || changes === 0} onClick={() => void apply()}>
            {changes === 0 ? '바뀌는 일정이 없어요' : `일정 ${changes}개 넣기`}
          </button>
        )}
      </footer>
    </div>
  )
}
