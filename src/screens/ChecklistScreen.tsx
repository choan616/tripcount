// 준비물 체크리스트 — 여행마다 챙길 것을 그룹으로 나눠 적고 체크하고 다른 그룹으로 옮긴다. 그룹 안에서 안 챙긴 것을 위, 챙긴 것을 아래에 둔다. 항목마다 '함께'(공유)와 '나만'(이 폰에만)을 고른다 (F-18, D-85, D-107)
import { useEffect, useState } from 'react'
import {
  addChecklistGroup,
  addChecklistItems,
  addCommonChecklist,
  COMMON_ITEM_COUNT,
  deleteChecklistGroup,
  deleteChecklistItem,
  loadChecklist,
  moveChecklistItem,
  renameChecklistGroup,
  setChecklistDone,
  setChecklistMine,
} from '../db/checklist.ts'
import { openTripCountDB } from '../db/index.ts'
import type { ChecklistGroup, ChecklistItem } from '../db/schema.ts'
import { heroArtClass } from '../trip/theme.ts'
import { Icon } from '../ui/icons.tsx'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { showToast } from '../ui/toast.ts'
import { useLoad } from '../ui/useLoad.ts'
import { TallHero } from '../ui/stickyHero.tsx'
import { TripBar, TripHeader, useTrip } from './TripShell.tsx'
import { FriendSay } from '../ui/Salad.tsx'

const newId = (): string => crypto.randomUUID()
/** 그룹 없는 항목, 지워진 그룹의 항목이 모이는 자리 */
const OTHER = '기타'

function nowLocal(): string {
  const d = new Date()
  const pad = (v: number): string => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** ⇄ 고르기 창에서 함께·나만을 바꾸는 값. 그룹 id 와 겹치지 않는다 */
const TOGETHER = '@together'
const MINE = '@mine'

/** 옮길 곳. id ''는 '기타' */
interface MoveTarget {
  id: string
  name: string
}

interface RowProps {
  item: ChecklistItem
  onToggle: () => void
  onDelete: () => void
  /** 지금 그룹 id('' = 기타)와 옮길 곳. 그룹이 하나뿐이면 그룹 목록은 빼고 함께·나만만 고른다 */
  move: { current: string; targets: readonly MoveTarget[]; onMove: (id: string) => void }
  onMine: (mine: boolean) => void
}

function CheckRow({ item, onToggle, onDelete, move, onMine }: RowProps): React.JSX.Element {
  const mine = item.mine === true
  const pick = (value: string): void => {
    if (value === TOGETHER || value === MINE) {
      if ((value === MINE) !== mine) onMine(value === MINE)
    } else move.onMove(value)
  }
  return (
    <li className={item.done ? 'packing-row is-done' : 'packing-row'}>
      <button type="button" role="checkbox" aria-checked={item.done} className="packing-toggle" onClick={onToggle}>
        <span className="packing-box" aria-hidden="true">
          {item.done && <Icon name="check" size={16} />}
        </span>
        <span className="packing-text">
          {item.text}
          {mine && <span className="packing-mine-tag">나만</span>}
        </span>
      </button>
      {/* 아이폰 기본 고르기 창으로 그룹과 함께·나만을 고른다. 투명한 select 를 아이콘 위에 덮는다 */}
      <label className="icon-button packing-move">
        <Icon name="move" size={18} />
        <select aria-label={`${item.text} 옮기기, 함께·나만 바꾸기`} value={move.current} onChange={(e) => pick(e.target.value)}>
          {move.targets.length > 1 && (
            <optgroup label="그룹">
              {move.targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </optgroup>
          )}
          {move.targets.length <= 1 && <option value={move.current}>{move.targets[0]?.name ?? OTHER}</option>}
          <optgroup label="누가 챙기나">
            <option value={TOGETHER}>{mine ? '함께 챙기기(동행자와 공유)' : '✓ 함께 챙기기(동행자와 공유)'}</option>
            <option value={MINE}>{mine ? '✓ 나만 챙기기(이 폰에만)' : '나만 챙기기(이 폰에만)'}</option>
          </optgroup>
        </select>
      </label>
      <button type="button" className="icon-button packing-delete" aria-label={`${item.text} 지우기`} onClick={onDelete}>
        <Icon name="close" size={18} />
      </button>
    </li>
  )
}

/** 그룹 맨 아래 적는 줄. 글을 적으면 + 버튼이 살아난다. 함께·나만 칩을 누르면 새로 넣을 항목의 공유가 바뀐다(모든 그룹이 같이) */
function AddRow({ groupName, onAdd, mine, onMine }: { groupName: string; onAdd: (text: string) => void; mine: boolean; onMine: () => void }): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (draft.trim() === '') return
    onAdd(draft)
    setDraft('')
  }
  return (
    <form className="packing-add" onSubmit={submit}>
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="챙길 것 적기"
        aria-label={`${groupName}에 챙길 것`}
        enterKeyHint="done"
        maxLength={80}
      />
      <button
        type="button"
        className={mine ? 'packing-share is-mine' : 'packing-share'}
        aria-label={mine ? '새 항목은 나만 챙기기. 누르면 함께로' : '새 항목은 함께 챙기기. 누르면 나만으로'}
        onClick={onMine}
      >
        <Icon name={mine ? 'user' : 'users'} size={15} />
        {mine ? '나만' : '함께'}
      </button>
      <button type="submit" className="icon-button packing-add-button" aria-label={`${groupName}에 넣기`} disabled={draft.trim() === ''}>
        <Icon name="plus" size={20} />
      </button>
    </form>
  )
}

interface GroupProps {
  /** 이 그룹 id. '기타'는 '' */
  id: string
  name: string
  items: readonly ChecklistItem[]
  folded: boolean
  onFold: () => void
  onToggle: (item: ChecklistItem) => void
  onDelete: (item: ChecklistItem) => void
  onAdd: (text: string) => void
  /** 새로 넣을 항목이 '나만'인가 */
  addMine: boolean
  onAddMine: () => void
  /** 옮길 곳 */
  targets: readonly MoveTarget[]
  onMove: (item: ChecklistItem, groupId: string) => void
  onMine: (item: ChecklistItem, mine: boolean) => void
  /** 없으면 '기타'처럼 이름 고치기·지우기가 없다 */
  onRename?: (name: string) => void
  onRemove?: () => void
}

function GroupSection({ id, name, items, folded, onFold, onToggle, onDelete, onAdd, addMine, onAddMine, targets, onMove, onMine, onRename, onRemove }: GroupProps): React.JSX.Element {
  const [editing, setEditing] = useState<string | null>(null)
  const done = items.filter((i) => i.done)
  const ordered = [...items.filter((i) => !i.done), ...done]

  const save = (e: React.FormEvent): void => {
    e.preventDefault()
    if (editing !== null && editing.trim() !== '') onRename?.(editing)
    setEditing(null)
  }

  return (
    <section className="packing-group" aria-label={name}>
      {editing === null ? (
        <div className="packing-group-head">
          <button type="button" className="packing-group-fold" aria-expanded={!folded} onClick={onFold}>
            <Icon name={folded ? 'down' : 'up'} size={18} />
            <span className="packing-group-name">{name}</span>
            {items.length > 0 && (
              <span className="packing-group-count num">
                {done.length}/{items.length}
              </span>
            )}
          </button>
          {onRename !== undefined && (
            <button type="button" className="icon-button packing-group-edit" aria-label={`${name} 그룹 이름 고치기`} onClick={() => setEditing(name)}>
              <Icon name="edit" size={18} />
            </button>
          )}
        </div>
      ) : (
        <form className="packing-group-editor" onSubmit={save}>
          <input type="text" value={editing} onChange={(e) => setEditing(e.target.value)} aria-label="그룹 이름" maxLength={30} autoFocus enterKeyHint="done" />
          <div className="packing-group-actions">
            <button type="button" className="text-button packing-group-remove" onClick={onRemove}>
              그룹 지우기
            </button>
            <span className="packing-group-spacer" />
            <button type="button" className="text-button" onClick={() => setEditing(null)}>
              취소
            </button>
            <button type="submit" className="text-button strong" disabled={editing.trim() === ''}>
              저장
            </button>
          </div>
        </form>
      )}
      {!folded && (
        <>
          {ordered.length > 0 && (
            <ul className="packing-list">
              {ordered.map((item) => (
                <CheckRow
                  key={item.id}
                  item={item}
                  onToggle={() => onToggle(item)}
                  onDelete={() => onDelete(item)}
                  move={{ current: id, targets, onMove: (to) => onMove(item, to) }}
                  onMine={(mine) => onMine(item, mine)}
                />
              ))}
            </ul>
          )}
          <AddRow groupName={name} onAdd={onAdd} mine={addMine} onMine={onAddMine} />
        </>
      )}
    </section>
  )
}

/** 새 그룹 이름을 적는 줄. 누르면 칸이 열린다 */
function NewGroup({ onCreate }: { onCreate: (name: string) => void }): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  if (draft === null) {
    return (
      <button type="button" className="text-button packing-new-group" onClick={() => setDraft('')}>
        <Icon name="plus" size={18} />
        그룹 추가
      </button>
    )
  }
  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (draft.trim() !== '') onCreate(draft)
    setDraft(null)
  }
  return (
    <form className="packing-group-editor packing-new-group-form" onSubmit={submit}>
      <input type="text" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="그룹 이름 (예: 아이 짐)" aria-label="새 그룹 이름" maxLength={30} autoFocus enterKeyHint="done" />
      <div className="packing-group-actions">
        <span className="packing-group-spacer" />
        <button type="button" className="text-button" onClick={() => setDraft(null)}>
          취소
        </button>
        <button type="submit" className="text-button strong" disabled={draft.trim() === ''}>
          만들기
        </button>
      </div>
    </form>
  )
}

export default function ChecklistScreen(): React.JSX.Element {
  const { trip } = useTrip()
  const [state] = useLoad((db) => loadChecklist(db, trip.id), [trip.id])
  // 체크는 화면에 먼저 보이고 기기에 쓴다. 읽은 목록을 받아 두고 여기서 고친다
  const [groups, setGroups] = useState<ChecklistGroup[] | null>(null)
  const [items, setItems] = useState<ChecklistItem[] | null>(null)
  // 접은 그룹. 이 화면에서만 기억한다
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  // 새로 넣을 항목을 '나만'으로. 처음엔 함께(지금까지와 같다). 이 화면에서만 기억한다
  const [addMine, setAddMine] = useState(false)
  useEffect(() => {
    if (state.status !== 'ready') return
    setGroups(state.data.groups)
    setItems(state.data.items)
  }, [state])

  const write = (job: () => Promise<void>, failText: string): void => {
    setError(null)
    job().catch((e: unknown) => setError(`${failText} ${errorMessage(e)}`))
  }
  const ctx = (): { now: string; newId: () => string } => ({ now: nowLocal(), newId })

  const add = (text: string, groupId: string | undefined): void => {
    write(async () => {
      const added = await addChecklistItems(await openTripCountDB(), trip.id, [text], ctx(), groupId, addMine)
      setItems((list) => [...(list ?? []), ...added])
    }, '넣지 못했어요.')
  }

  const addCommon = (): void => {
    write(async () => {
      const added = await addCommonChecklist(await openTripCountDB(), trip.id, ctx())
      setGroups((list) => [...(list ?? []), ...added.groups])
      setItems((list) => [...(list ?? []), ...added.items])
    }, '넣지 못했어요.')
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

  const moveItem = (item: ChecklistItem, to: string): void => {
    const groupId = to === '' ? undefined : to
    const name = to === '' ? OTHER : (groups?.find((g) => g.id === to)?.name ?? OTHER)
    setItems(
      (list) =>
        list?.map((i) => {
          if (i.id !== item.id) return i
          const { groupId: _drop, ...rest } = i
          return groupId === undefined ? rest : { ...rest, groupId }
        }) ?? null,
    )
    write(async () => {
      await moveChecklistItem(await openTripCountDB(), item.id, groupId)
      showToast(`'${item.text}' ${name}로 옮겼어요`)
    }, '옮기지 못했어요.')
  }

  const setMine = (item: ChecklistItem, mine: boolean): void => {
    setItems(
      (list) =>
        list?.map((i) => {
          if (i.id !== item.id) return i
          const { mine: _drop, ...rest } = i
          return mine ? { ...rest, mine: true } : rest
        }) ?? null,
    )
    write(async () => {
      await setChecklistMine(await openTripCountDB(), item.id, mine)
      showToast(mine ? `'${item.text}' 나만 챙기기로 바꿨어요` : `'${item.text}' 함께 챙기기로 바꿨어요`)
    }, '바꾸지 못했어요.')
  }

  const createGroup = (name: string): void => {
    write(async () => {
      const group = await addChecklistGroup(await openTripCountDB(), trip.id, name, ctx())
      if (group !== null) setGroups((list) => [...(list ?? []), group])
    }, '그룹을 만들지 못했어요.')
  }

  const renameGroup = (group: ChecklistGroup, name: string): void => {
    const trimmed = name.trim()
    setGroups((list) => list?.map((g) => (g.id === group.id ? { ...g, name: trimmed } : g)) ?? null)
    write(async () => renameChecklistGroup(await openTripCountDB(), group.id, trimmed), '이름을 바꾸지 못했어요.')
  }

  const removeGroup = (group: ChecklistGroup): void => {
    setGroups((list) => list?.filter((g) => g.id !== group.id) ?? null)
    setItems(
      (list) =>
        list?.map((i) => {
          if (i.groupId !== group.id) return i
          const { groupId: _drop, ...rest } = i
          return rest
        }) ?? null,
    )
    write(async () => {
      const moved = await deleteChecklistGroup(await openTripCountDB(), group.id)
      showToast(moved > 0 ? `'${group.name}' 그룹을 지우고 ${moved}개는 ${OTHER}로 옮겼어요` : `'${group.name}' 그룹을 지웠어요`)
    }, '그룹을 지우지 못했어요.')
  }

  const fold = (key: string): void => {
    setFolded((set) => {
      const next = new Set(set)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const all = items ?? []
  const total = all.length
  const doneCount = all.filter((i) => i.done).length
  const groupIds = new Set((groups ?? []).map((g) => g.id))
  const others = all.filter((i) => i.groupId === undefined || !groupIds.has(i.groupId))
  const showOther = others.length > 0 || (groups ?? []).length === 0
  const targets: MoveTarget[] = [...(groups ?? []).map((g) => ({ id: g.id, name: g.name })), { id: '', name: OTHER }]

  return (
    <>
      <TallHero className={`hero hero-schedule hero-tab ${heroArtClass(trip)}`.trim()} artClass={heroArtClass(trip)} bar={<TripBar trip={trip} />}>
        <TripHeader trip={trip} />
        {/* 비어 있어도 '0 / 0'과 빈 막대를 둬 머리 높이가 다른 때와 같다 */}
        {items !== null && (
          <div className="list-summary checklist-summary">
            <div className="list-summary-total num">
              {doneCount} <span className="checklist-of">/ {total}</span>
            </div>
            <div className="list-summary-sub">
              {total === 0 ? '아직 챙길 것이 없어요' : doneCount === total ? '다 챙겼어요' : `준비물 ${total}개 중 ${doneCount}개 챙겼어요`}
            </div>
            <div className="checklist-track" aria-hidden="true">
              <div className="checklist-fill" style={{ width: total === 0 ? '0%' : `${(doneCount / total) * 100}%` }} />
            </div>
          </div>
        )}
      </TallHero>

      <main className="screen-body">
        {state.status === 'loading' && <Loading />}
        {state.status === 'error' && <LoadError error={state.error} />}

        {groups !== null && items !== null && (
          <>
            {error !== null && (
              <div className="notice" role="alert">
                {error}
              </div>
            )}

            {total === 0 && groups.length === 0 && (
              <div className="empty-block">
                <FriendSay>
                  <p className="empty-text">아직 준비물이 없어요. 자주 챙기는 것을 그룹별로 넣은 뒤 필요 없는 건 지우거나, 아래에 바로 적어 보세요.</p>
                </FriendSay>
                <button type="button" className="text-button" onClick={addCommon}>
                  자주 챙기는 것 {COMMON_ITEM_COUNT}개 넣기
                </button>
              </div>
            )}

            {groups.map((group) => (
              <GroupSection
                key={group.id}
                id={group.id}
                name={group.name}
                items={all.filter((i) => i.groupId === group.id)}
                folded={folded.has(group.id)}
                onFold={() => fold(group.id)}
                onToggle={toggle}
                onDelete={remove}
                onAdd={(text) => add(text, group.id)}
                addMine={addMine}
                onAddMine={() => setAddMine((v) => !v)}
                targets={targets}
                onMove={moveItem}
                onMine={setMine}
                onRename={(name) => renameGroup(group, name)}
                onRemove={() => removeGroup(group)}
              />
            ))}

            {showOther && (
              <GroupSection
                id=""
                name={OTHER}
                items={others}
                folded={folded.has('')}
                onFold={() => fold('')}
                onToggle={toggle}
                onDelete={remove}
                onAdd={(text) => add(text, undefined)}
                addMine={addMine}
                onAddMine={() => setAddMine((v) => !v)}
                targets={targets}
                onMove={moveItem}
                onMine={setMine}
              />
            )}

            <NewGroup onCreate={createGroup} />
          </>
        )}
      </main>
    </>
  )
}
