// 저장 알림(토스트) 상태 — 아무 화면에서나 showToast 로 띄우면 Toaster 가 화면 아래에 잠깐 보였다 지운다. '되돌리기' 같은 버튼 하나를 달 수 있다
export type ToastAction = { label: string; run: () => void }
export type Toast = { id: number; text: string; leaving: boolean; action?: ToastAction }

/** 보이는 시간과 사라지는 움직임 시간(ms). 사라지는 시간은 CSS 의 --dur 과 맞춘다 */
export const TOAST_SHOW_MS = 2400
export const TOAST_LEAVE_MS = 300
/** 버튼이 달린 알림은 누를 틈을 더 준다 */
export const TOAST_ACTION_MS = 5000

let current: Toast | null = null
let seq = 0
let timers: ReturnType<typeof setTimeout>[] = []
const listeners = new Set<() => void>()

function emit(next: Toast | null): void {
  current = next
  for (const l of listeners) l()
}

function clearTimers(): void {
  for (const t of timers) clearTimeout(t)
  timers = []
}

/** 알림을 띄운다. 이미 떠 있으면 새 글로 바꾸고 시간을 처음부터 다시 잰다. showMs 를 주면 그만큼 보인다(긴 안내 글) */
export function showToast(text: string, action?: ToastAction, showMs?: number): void {
  clearTimers()
  const id = ++seq
  const show = showMs ?? (action === undefined ? TOAST_SHOW_MS : TOAST_ACTION_MS)
  emit(action === undefined ? { id, text, leaving: false } : { id, text, leaving: false, action })
  timers.push(
    setTimeout(() => {
      if (current?.id === id) emit({ ...current, leaving: true })
    }, show),
    setTimeout(() => {
      if (current?.id === id) emit(null)
    }, show + TOAST_LEAVE_MS),
  )
}

/** 알림의 버튼을 누른다. 알림을 먼저 닫아 두 번 눌리지 않게 한다 */
export function runToastAction(): void {
  const action = current?.action
  dismissToast()
  action?.run()
}

/** 알림을 바로 지운다(누르면 닫기) */
export function dismissToast(): void {
  clearTimers()
  emit(null)
}

export function currentToast(): Toast | null {
  return current
}

export function subscribeToast(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
