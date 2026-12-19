// 앱 테마(라임 / 숲 / 와인) 고르기와 저장 — <html data-theme> 로 tokens.css 의 테마 블록을 켠다 (D-111, 이름 D-114)

export type AppThemeId = 'lime' | 'forest' | 'berry'

export interface AppTheme {
  id: AppThemeId
  name: string
  /** 설정 고르기 칸에 보일 색 셋: 머리 바탕, 주 버튼, 핀 */
  swatch: readonly [string, string, string]
  /** 홈 화면 앱 상태 표시줄 색 (= 머리 바탕) */
  themeColor: string
}

export const APP_THEMES: readonly AppTheme[] = [
  { id: 'lime', name: '라임', swatch: ['#F1F2EE', '#1D2024', '#C5EA55'], themeColor: '#F1F2EE' },
  { id: 'forest', name: '숲', swatch: ['#E7EEE8', '#1E5A45', '#E3A400'], themeColor: '#E7EEE8' },
  { id: 'berry', name: '와인', swatch: ['#F2EDF0', '#7D2452', '#C2477F'], themeColor: '#F2EDF0' },
]

export const DEFAULT_THEME: AppThemeId = 'lime'
/** 테마는 기기마다 따로다. 공유 여행으로 동행자 폰에 가지 않는다 */
export const THEME_KEY = 'tripcount.appTheme.v1'

export function parseTheme(raw: string | null): AppThemeId {
  return APP_THEMES.some((t) => t.id === raw) ? (raw as AppThemeId) : DEFAULT_THEME
}

export function loadTheme(): AppThemeId {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY))
  } catch {
    return DEFAULT_THEME
  }
}

/** <html data-theme> 와 theme-color 를 맞춘다. 기본 테마는 data-theme 을 지워 :root 값을 쓴다 */
export function applyTheme(id: AppThemeId): void {
  const root = document.documentElement
  if (id === DEFAULT_THEME) delete root.dataset.theme
  else root.dataset.theme = id
  const color = APP_THEMES.find((t) => t.id === id)?.themeColor
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta !== null && color !== undefined) meta.setAttribute('content', color)
}

export function saveTheme(id: AppThemeId): void {
  try {
    localStorage.setItem(THEME_KEY, id)
  } catch {
    // 저장이 막힌 브라우저(사생활 보호 모드 등)는 이번 실행에만 바뀐다
  }
  applyTheme(id)
}
