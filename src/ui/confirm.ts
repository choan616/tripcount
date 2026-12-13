// 확인 창 상태 — askConfirm 이 창을 띄우고 사용자가 고른 답을 Promise 로 돌려준다. 그리는 쪽은 ConfirmHost
export type ConfirmTone = 'danger' | 'primary'

export type ConfirmOptions = {
  title: string
  message?: string
  confirmLabel: string
  cancelLabel?: string
  /** danger 는 빨간 버튼(지우기·버리기처럼 되돌릴 수 없는 일), primary 는 코럴 주 버튼 */
  tone?: ConfirmTone
}

export type ConfirmRequest = ConfirmOptions & { id: number }

let current: { request: ConfirmRequest; resolve: (ok: boolean) => void } | null = null
let seq = 0
const listeners = new Set<() => void>()

function emit(): void {
  for (const l of listeners) l()
}

/** 확인 창을 띄운다. 이미 떠 있던 창은 취소로 닫는다 */
export function askConfirm(options: ConfirmOptions): Promise<boolean> {
  current?.resolve(false)
  return new Promise<boolean>((resolve) => {
    current = { request: { ...options, id: ++seq }, resolve }
    emit()
  })
}

/** 지금 창의 답을 정하고 닫는다. id 가 다르면(이미 바뀐 창) 무시한다 */
export function answerConfirm(id: number, ok: boolean): void {
  if (current === null || current.request.id !== id) return
  const { resolve } = current
  current = null
  emit()
  resolve(ok)
}

export function currentConfirm(): ConfirmRequest | null {
  return current?.request ?? null
}

export function subscribeConfirm(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
