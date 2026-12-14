// 준비물 체크리스트 — 여행마다 챙길 것을 적고 체크한다. 안 챙긴 것을 위, 챙긴 것을 아래에 둔다 (F-18, D-85)
import { useEffect, useState } from 'react'
import { addChecklistItems, COMMON_ITEMS, deleteChecklistItem, listChecklist, setChecklistDone } from '../db/checklist.ts'
import { openTripCountDB } from '../db/index.ts'
import type { ChecklistItem } from '../db/schema.ts'
import { heroArtClass } from '../trip/theme.ts'
import { Icon } from '../ui/icons.tsx'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { showToast } from '../ui/toast.ts'
import { useLoad } from '../ui/useLoad.ts'
import { TripHeader, useTrip } from './TripShell.tsx'

const newId = (): string => crypto.randomUUID()

function nowLocal(): string {
  const d = new Date()
  const pad = (v: number): string => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function CheckRow({ item, onToggle, onDelete }: { item: ChecklistItem; onToggle: () => void; onDelete: () => void }): React.JSX.Element {
  return (
    <li className={item.done ? 'packing-row is-done' : 'packing-row'}>
      <button type="button" role="checkbox" aria-checked={item.done} className="packing-toggle" onClick={onToggle}>
        <span className="packing-box" aria-hidden="true">
          {item.done && <Icon name="check" size={16} />}
        </span>
        <span className="packing-text">{item.text}</span>
      </button>
      <button type="button" className="icon-button packing-delete" aria-label={`${item.text} 지우기`} onClick={onDelete}>
        <Icon name="close" size={18} />
      </button>
    </li>
  )
}

export default function ChecklistScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const [state] = useLoad((db) => listChecklist(db, trip.id), [trip.id])
  // 체크는 화면에 먼저 보이고 기기에 쓴다. 읽은 목록을 받아 두고 여기서 고친다
  const [items, setItems] = useState<ChecklistItem[] | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (state.status === 'ready') setItems(state.data)
  }, [state])

  const write = (job: () => Promise<void>, failText: string): void => {
    setError(null)
    job().catch((e: unknown) => setError(`${failText} ${errorMessage(e)}`))
  }

  const add = (texts: readonly string[]): void => {
    write(async () => {
      const added = await addChecklistItems(await openTripCountDB(), trip.id, texts, { now: nowLocal(), newId })
      setItems((list) => [...(list ?? []), ...added])
    }, '넣지 못했어요.')
  }

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (draft.trim() === '') return
    add([draft])
    setDraft('')
  }

  const toggle = (item: ChecklistItem): void => {
    const done = !item.done
    setItems((list) => list?.map((i) => (i.id === item.id ? { ...i, done } : i)) ?? null)
    write(async () => setChecklistDone(await openTripCountDB(), item.id, done), '체크를 저장하지 못했어요.')
  }

  const remove = (item: ChecklistItem): void => {
    setItems((list) => list?.filter((i) => i.id !== item.id) ?? null)
    write(async () => {
      await deleteChecklistItem(await openTripCountDB(), item.id)
      showToast(`'${item.text}' 지웠어요`)
    }, '지우지 못했어요.')
  }

  const todo = items?.filter((i) => !i.done) ?? []
  const done = items?.filter((i) => i.done) ?? []
  const total = todo.length + done.length

  return (
    <>
      <div className={`hero hero-schedule ${heroArtClass(trip)}`.trim()}>
        <TripHeader trip={trip} />
        {total > 0 && (
          <div className="list-summary">
            <div className="list-summary-total num">
              {done.length} <span className="checklist-of">/ {total}</span>
            </div>
            <div className="list-summary-sub">{done.length === total ? '다 챙겼어요' : `준비물 ${total}개 중 ${done.length}개 챙겼어요`}</div>
            <div className="checklist-track" aria-hidden="true">
              <div className="checklist-fill" style={{ width: `${(done.length / total) * 100}%` }} />
            </div>
          </div>
        )}
      </div>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}

        {items !== null && (
          <>
            <form className="checklist-add" onSubmit={submit}>
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="챙길 것 적기"
                aria-label="챙길 것"
                enterKeyHint="done"
                maxLength={80}
              />
              <button type="submit" className="checklist-add-button" aria-label="넣기" disabled={draft.trim() === ''}>
                <Icon name="plus" />
              </button>
            </form>

            {error !== null && (
              <div className="notice" role="alert">
                {error}
              </div>
            )}

            {total === 0 && (
              <div className="empty-block">
                <p className="empty-text">아직 준비물이 없어요. 위에 적거나, 흔히 챙기는 것을 넣은 뒤 필요 없는 건 지워 보세요.</p>
                <button type="button" className="text-button" onClick={() => add(COMMON_ITEMS)}>
                  자주 챙기는 것 {COMMON_ITEMS.length}개 넣기
                </button>
              </div>
            )}

            {todo.length > 0 && (
              <section aria-label="챙길 것">
                <h2 className="section-title checklist-heading">챙길 것 {todo.length}</h2>
                <ul className="packing-list">
                  {todo.map((item) => (
                    <CheckRow key={item.id} item={item} onToggle={() => toggle(item)} onDelete={() => remove(item)} />
                  ))}
                </ul>
              </section>
            )}

            {done.length > 0 && (
              <section aria-label="챙긴 것">
                <h2 className="section-title checklist-heading">챙긴 것 {done.length}</h2>
                <ul className="packing-list">
                  {done.map((item) => (
                    <CheckRow key={item.id} item={item} onToggle={() => toggle(item)} onDelete={() => remove(item)} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </>
  )
}
