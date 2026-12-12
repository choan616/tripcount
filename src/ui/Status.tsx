// 읽는 중·오류·새로고침 필요 안내 — 모든 화면이 같은 모양으로 보여 준다
import { ReloadRequiredError } from '../db/index.ts'

export function Loading(): React.JSX.Element {
  return <p className="status-line" role="status">불러오는 중…</p>
}

export function LoadError({ error }: { error: unknown }): React.JSX.Element {
  if (error instanceof ReloadRequiredError) {
    return (
      <div className="notice" role="alert">
        <span>앱이 다른 탭에서 새 버전으로 바뀌었어요.</span>
        <button type="button" className="link-button" onClick={() => window.location.reload()}>
          새로고침
        </button>
      </div>
    )
  }
  return (
    <div className="notice" role="alert">
      저장소를 열지 못했어요. {error instanceof Error ? error.message : String(error)}
    </div>
  )
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
