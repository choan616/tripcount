// S10 설정 — 구글 드라이브 백업(F-19), 분류 관리(F-17), 환율 공급원(F-12), 공유받은 여행 열기. 기본 분류는 순서만, 사용자 분류는 이름·색·순서·삭제까지 바꾼다
import { useState } from 'react'
import type { Category } from '../db/schema.ts'
import { openTripCountDB } from '../db/index.ts'
import {
  addCategory,
  CATEGORY_COLORS,
  CategoryInUseError,
  deleteCategory,
  listCategories,
  moveCategory,
  updateCategory,
} from '../db/categories.ts'
import { buildTimeApiKey, type RateProvider } from '../rates/providers.ts'
import { loadRateProvider, saveRateProvider } from '../rates/rates.ts'
import { APP_THEMES, type AppThemeId, loadTheme, saveTheme } from '../ui/appTheme.ts'
import { askConfirm } from '../ui/confirm.ts'
import { Icon } from '../ui/icons.tsx'
import { errorMessage, LoadError, Loading } from '../ui/Status.tsx'
import { useBack } from '../ui/useBack.ts'
import { useLoad } from '../ui/useLoad.ts'
import { PinnedHero } from '../ui/stickyHero.tsx'
import { CURRENT, shortBuild } from '../pwa/version.ts'
import BackupSection from './BackupSection.tsx'
import { JoinShareSection } from './JoinShare.tsx'

function ColorPicker({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }): React.JSX.Element {
  return (
    <div className="color-picker" role="radiogroup" aria-label={label}>
      {CATEGORY_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={color === value}
          aria-label={color}
          className="color-swatch"
          style={{ background: color }}
          onClick={() => onChange(color)}
        />
      ))}
    </div>
  )
}

function CategoryRow({
  category,
  first,
  last,
  onChanged,
  onError,
}: {
  category: Category
  first: boolean
  last: boolean
  onChanged: () => void
  onError: (text: string) => void
}): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(category.name)
  const [color, setColor] = useState(category.color)

  async function run(action: () => Promise<void>): Promise<boolean> {
    try {
      await action()
      onChanged()
      return true
    } catch (e) {
      onError(e instanceof CategoryInUseError ? `'${category.name}'을(를) 쓰는 지출이 ${e.count}건 있어 지울 수 없어요.` : errorMessage(e))
      return false
    }
  }

  async function saveEdit(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    if (await run(async () => updateCategory(await openTripCountDB(), category.id, { name, color }))) setEditing(false)
  }

  if (editing) {
    return (
      <li className="category-row editing">
        <form onSubmit={(e) => void saveEdit(e)} className="category-edit">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} aria-label="분류 이름" autoFocus />
          <ColorPicker value={color} onChange={setColor} label="분류 색" />
          <div className="button-row">
            <button type="button" className="text-button" onClick={() => setEditing(false)}>
              취소
            </button>
            <button type="submit" className="text-button strong">
              저장
            </button>
          </div>
        </form>
      </li>
    )
  }

  return (
    <li className="category-row">
      <span className="dot" style={{ background: category.color }} aria-hidden="true" />
      <span className="category-name">
        {category.name}
        {category.isDefault && <span className="badge">기본</span>}
      </span>
      <button
        type="button"
        className="icon-button"
        aria-label={`${category.name} 위로`}
        disabled={first}
        onClick={() => void run(async () => moveCategory(await openTripCountDB(), category.id, -1))}
      >
        <Icon name="up" size={20} />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={`${category.name} 아래로`}
        disabled={last}
        onClick={() => void run(async () => moveCategory(await openTripCountDB(), category.id, 1))}
      >
        <Icon name="down" size={20} />
      </button>
      {!category.isDefault && (
        <>
          <button type="button" className="icon-button" aria-label={`${category.name} 고치기`} onClick={() => setEditing(true)}>
            <Icon name="edit" size={20} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`${category.name} 지우기`}
            onClick={() => {
              void askConfirm({ title: `'${category.name}' 분류를 지울까요?`, confirmLabel: '지우기' }).then((ok) => {
                if (ok) void run(async () => deleteCategory(await openTripCountDB(), category.id))
              })
            }}
          >
            <Icon name="trash" size={20} />
          </button>
        </>
      )}
    </li>
  )
}

/** 앱 테마 고르기 (D-111). 이 기기에만 저장한다 */
function ThemeSection(): React.JSX.Element {
  const [theme, setTheme] = useState<AppThemeId>(loadTheme)
  return (
    <section className="list-section">
      <h2 className="section-title" id="theme-title">
        테마
      </h2>
      <div role="radiogroup" aria-labelledby="theme-title" className="theme-choices">
        {APP_THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={theme === t.id}
            className="theme-choice"
            onClick={() => {
              saveTheme(t.id)
              setTheme(t.id)
            }}
          >
            <span className="theme-swatch" aria-hidden="true">
              <span style={{ background: t.swatch[0] }} />
              <span style={{ background: t.swatch[1] }} />
              <span style={{ background: t.swatch[2] }} />
            </span>
            {t.name}
          </button>
        ))}
      </div>
      <p className="field-hint theme-hint">이 폰에서만 바뀌어요. 동행자 폰은 각자 고를 수 있어요.</p>
    </section>
  )
}

const PROVIDER_LABEL: Readonly<Record<RateProvider, { name: string; hint: string }>> = {
  frankfurter: { name: 'Frankfurter', hint: '키 없이 지출한 날의 환율을 받아요' },
  'exchangerate-api': { name: 'ExchangeRate-API', hint: '빌드에 넣은 키로 오늘 환율을 받아요. 지난 날짜는 Frankfurter 로 받아요' },
  manual: { name: '직접 입력만', hint: '환율을 받지 않고 친 값만 써요' },
}

/** 환율 공급원 고르기. 키 경로는 빌드에 키가 들어 있을 때만 보인다 — 키 값은 화면에 보이지 않는다 */
function RateSection(): React.JSX.Element {
  const [state, reload] = useLoad(loadRateProvider, [])
  const choices: RateProvider[] = buildTimeApiKey() === null ? ['frankfurter', 'manual'] : ['frankfurter', 'exchangerate-api', 'manual']
  return (
    <section className="list-section">
      <h2 className="section-title" id="rate-title">
        환율
      </h2>
      {state.status === 'error' && <LoadError error={state.error} />}
      {state.status === 'ready' && (
        <div role="radiogroup" aria-labelledby="rate-title" className="choice-chips">
          {choices.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={state.data === p}
              className="choice-chip"
              onClick={() => void openTripCountDB().then((db) => saveRateProvider(db, p)).then(reload)}
            >
              {PROVIDER_LABEL[p].name}
            </button>
          ))}
        </div>
      )}
      {state.status === 'ready' && (
        <p className="field-hint rate-hint">
          {PROVIDER_LABEL[state.data].hint}. 카드 지출은 환율을 쓰지 않고 명세서의 원화를 따로 적어요. 출처: Frankfurter (frankfurter.dev)
        </p>
      )}
    </section>
  )
}

export default function SettingsScreen(): React.JSX.Element {
  const back = useBack('/')
  const [state, reload] = useLoad(listCategories, [])
  const [name, setName] = useState('')
  const [color, setColor] = useState(CATEGORY_COLORS[0]!)
  const [message, setMessage] = useState<string | null>(null)

  async function add(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    setMessage(null)
    try {
      await addCategory(await openTripCountDB(), name, color)
      setName('')
      reload()
    } catch (e) {
      setMessage(errorMessage(e))
    }
  }

  return (
    <div className="screen">
      <PinnedHero className="hero hero-entry">
        <header className="hero-bar">
          <button type="button" className="icon-button" aria-label="뒤로" onClick={back}>
            <Icon name="back" />
          </button>
          <h1 className="screen-title">설정</h1>
          <span className="icon-button-spacer" />
        </header>
      </PinnedHero>

      <main className="screen-body settings-body">
        <ThemeSection />
        <BackupSection />
        <section className="list-section">
          <h2 className="section-title">분류</h2>
          <p className="field-hint">기본 분류는 순서만 바꿀 수 있어요. 지출 입력에서 이 순서대로 보여요.</p>
          {state.status === 'loading' && <Loading />}
          {state.status === 'error' && <LoadError error={state.error} />}
          {state.status === 'ready' && (
            <ul className="category-list">
              {state.data.map((category, i) => (
                <CategoryRow
                  key={`${category.id}:${category.name}:${category.color}`}
                  category={category}
                  first={i === 0}
                  last={i === state.data.length - 1}
                  onChanged={() => {
                    setMessage(null)
                    reload()
                  }}
                  onError={setMessage}
                />
              ))}
            </ul>
          )}
          {message !== null && (
            <div className="notice" role="alert">
              {message}
            </div>
          )}
          <form className="category-add" onSubmit={(e) => void add(e)}>
            <label className="field">
              <span className="field-label">새 분류</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="선물" maxLength={20} />
            </label>
            <ColorPicker value={color} onChange={setColor} label="새 분류 색" />
            <button type="submit" className="text-button strong">
              <Icon name="plus" size={18} /> 추가
            </button>
          </form>
        </section>
        <RateSection />
        <JoinShareSection />
        <p className="field-hint num">버전 {shortBuild(CURRENT.build)}</p>
      </main>
    </div>
  )
}
