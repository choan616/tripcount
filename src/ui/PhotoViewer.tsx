// 영수증 사진 크게 보기 — 앱 안에서 화면 가득 띄운다. 두 손가락 확대·끌기, 두 번 눌러 확대/맞춤, 닫기 버튼·Esc 로 닫기
import { useEffect, useRef, useState } from 'react'
import { Icon } from './icons.tsx'
import { clampView, doubleTapView, fitSize, panView, pinchView, RESET, type Point, type Size, type View } from './zoom.ts'

type Gesture =
  | { kind: 'none' }
  | { kind: 'pan'; start: View; from: Point }
  | { kind: 'pinch'; start: View; a: Point; b: Point; ids: [number, number] }

const DOUBLE_TAP_MS = 300
const TAP_SLOP = 24

export default function PhotoViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const [view, setView] = useState<View>(RESET)
  const [animate, setAnimate] = useState(false)
  const viewRef = useRef<View>(RESET)
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture>({ kind: 'none' })
  const lastTap = useRef<{ at: Point; time: number } | null>(null)
  const downAt = useRef<Point | null>(null)
  // 한 번이라도 두 손가락이 닿았던 동작은 누르기로 치지 않는다
  const wasMulti = useRef(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog !== null && !dialog.open) dialog.showModal()
    // 아이폰 사파리는 두 손가락 벌리기를 화면 전체 확대로도 받으려 해서 막는다(touch-action 에 더한 보험)
    const stop = (e: Event): void => e.preventDefault()
    dialog?.addEventListener('gesturestart', stop)
    return () => {
      dialog?.removeEventListener('gesturestart', stop)
      if (dialog?.open === true) dialog.close()
    }
  }, [])

  function sizes(): { stage: Size; fitted: Size } {
    const rect = stageRef.current?.getBoundingClientRect()
    const stage = { width: rect?.width ?? 0, height: rect?.height ?? 0 }
    const img = imgRef.current
    const natural = { width: img?.naturalWidth ?? 0, height: img?.naturalHeight ?? 0 }
    return { stage, fitted: fitSize(natural, stage) }
  }

  /** 화면 좌표를 무대 가운데 기준 좌표로 */
  function local(e: React.PointerEvent): Point {
    const rect = stageRef.current?.getBoundingClientRect()
    return { x: e.clientX - (rect?.left ?? 0) - (rect?.width ?? 0) / 2, y: e.clientY - (rect?.top ?? 0) - (rect?.height ?? 0) / 2 }
  }

  function apply(next: View, smooth: boolean): void {
    const { stage, fitted } = sizes()
    const clamped = clampView(next, fitted, stage)
    viewRef.current = clamped
    setAnimate(smooth)
    setView(clamped)
  }

  /** 손가락 수가 바뀔 때마다 지금 모양에서 동작을 새로 시작한다 */
  function restart(): void {
    const entries = [...pointers.current.entries()]
    if (entries.length >= 2) {
      wasMulti.current = true
      const [[ia, a], [ib, b]] = entries as [[number, Point], [number, Point]]
      gesture.current = { kind: 'pinch', start: viewRef.current, a, b, ids: [ia, ib] }
    } else if (entries.length === 1) {
      gesture.current = { kind: 'pan', start: viewRef.current, from: entries[0]![1] }
    } else {
      gesture.current = { kind: 'none' }
    }
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>): void {
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = local(e)
    pointers.current.set(e.pointerId, p)
    if (pointers.current.size === 1) {
      downAt.current = p
      wasMulti.current = false
    }
    restart()
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>): void {
    if (!pointers.current.has(e.pointerId)) return
    const p = local(e)
    pointers.current.set(e.pointerId, p)
    const g = gesture.current
    if (g.kind === 'pinch') {
      const a1 = pointers.current.get(g.ids[0])
      const b1 = pointers.current.get(g.ids[1])
      if (a1 !== undefined && b1 !== undefined) apply(pinchView(g.start, g.a, g.b, a1, b1), false)
    } else if (g.kind === 'pan' && g.start.scale > 1) {
      apply(panView(g.start, g.from, p), false)
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>): void {
    if (!pointers.current.has(e.pointerId)) return
    const p = local(e)
    const single = pointers.current.size === 1 && gesture.current.kind === 'pan'
    pointers.current.delete(e.pointerId)
    restart()
    if (!single || wasMulti.current || e.type === 'pointercancel') return
    // 거의 움직이지 않고 뗐으면 누르기. 짧은 사이에 두 번이면 확대/맞춤
    const start = downAt.current
    if (start === null || Math.hypot(p.x - start.x, p.y - start.y) > TAP_SLOP) return
    const now = e.timeStamp
    const prev = lastTap.current
    if (prev !== null && now - prev.time < DOUBLE_TAP_MS && Math.hypot(p.x - prev.at.x, p.y - prev.at.y) < TAP_SLOP * 2) {
      lastTap.current = null
      apply(doubleTapView(viewRef.current, p), true)
    } else {
      lastTap.current = { at: p, time: now }
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="photo-viewer"
      aria-label={alt}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div
        ref={stageRef}
        className="photo-viewer-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          draggable={false}
          className={animate ? 'photo-viewer-img photo-viewer-animate' : 'photo-viewer-img'}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        />
      </div>
      <button type="button" className="photo-viewer-close" aria-label="사진 닫기" autoFocus onClick={onClose}>
        <Icon name="close" />
      </button>
      {view.scale === 1 && <p className="photo-viewer-hint">두 손가락으로 벌리거나 두 번 눌러 크게 봐요</p>}
    </dialog>
  )
}
