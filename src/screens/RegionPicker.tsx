// S8 영역 지정 — 영수증 사진 위에 한 손가락으로 사각형을 긋고(두 손가락은 확대·이동) 손을 떼면 그 부분만 다시 읽어 필드 하나를 채운다 (F-24)
import { useRef, useState } from 'react'
import type { Region } from '../ocr/engine.ts'
import type { RegionField, RegionValue } from '../receipt/region.ts'
import { REGION_FIELD_LABEL } from '../receipt/region.ts'
import { Icon } from '../ui/icons.tsx'

type ReadState = { status: 'idle' } | { status: 'reading' } | { status: 'read'; value: RegionValue } | { status: 'failed'; message: string }

interface Point {
  x: number
  y: number
}

const MIN_SCALE = 1
const MAX_SCALE = 6

export default function RegionPicker({
  imageUrl,
  field,
  read,
  onApply,
  onClose,
}: {
  imageUrl: string
  field: RegionField
  read: (region: Region) => Promise<RegionValue | null>
  onApply: (value: RegionValue) => void
  onClose: () => void
}): React.JSX.Element {
  const stageRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const drawStart = useRef<Point | null>(null)
  const pinch = useRef<{ dist: number; mid: Point; scale: number; tx: number; ty: number } | null>(null)
  const [view, setView] = useState({ scale: 1, tx: 0, ty: 0 })
  const [rect, setRectState] = useState<Region | null>(null)
  // 손을 뗄 때 마지막 사각형을 바로 읽으려고 값을 ref 에도 둔다(상태는 다음 그리기에서야 바뀐다)
  const rectRef = useRef<Region | null>(null)
  const setRect = (r: Region | null): void => {
    rectRef.current = r
    setRectState(r)
  }
  const [state, setState] = useState<ReadState>({ status: 'idle' })
  const readSeq = useRef(0)

  /** 화면 좌표 → 사진 기준 0~1. 변환(확대·이동)이 걸린 뒤의 실제 위치로 잰다 */
  function toImage(p: Point): Point {
    const box = imageRef.current?.getBoundingClientRect()
    if (box === undefined || box.width === 0) return { x: 0, y: 0 }
    return { x: Math.min(1, Math.max(0, (p.x - box.left) / box.width)), y: Math.min(1, Math.max(0, (p.y - box.top) / box.height)) }
  }

  function toStage(p: Point): Point {
    const box = stageRef.current?.getBoundingClientRect()
    return box === undefined ? p : { x: p.x - box.left, y: p.y - box.top }
  }

  function startPinch(): void {
    const [a, b] = [...pointers.current.values()]
    if (a === undefined || b === undefined) return
    drawStart.current = null
    const mid = toStage({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid, ...view }
  }

  function onPointerDown(e: React.PointerEvent): void {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 1) {
      readSeq.current++
      setState({ status: 'idle' })
      drawStart.current = toImage({ x: e.clientX, y: e.clientY })
    } else if (pointers.current.size === 2) {
      // 두 번째 손가락이 닿으면 그리던 사각형을 접고 확대·이동으로 바꾼다
      setRect(null)
      startPinch()
    }
  }

  function onPointerMove(e: React.PointerEvent): void {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const p = pinch.current
    if (p !== null && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()]
      if (a === undefined || b === undefined) return
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, (p.scale * Math.hypot(a.x - b.x, a.y - b.y)) / p.dist))
      const mid = toStage({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
      // 처음 두 손가락 가운데에 있던 사진 점이 지금 가운데에 오게 옮긴다
      const k = scale / p.scale
      setView({ scale, tx: mid.x - (p.mid.x - p.tx) * k, ty: mid.y - (p.mid.y - p.ty) * k })
      return
    }
    const start = drawStart.current
    if (start === null) return
    const end = toImage({ x: e.clientX, y: e.clientY })
    setRect({ x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y) })
  }

  function onPointerUp(e: React.PointerEvent): void {
    pointers.current.delete(e.pointerId)
    if (pinch.current !== null) {
      if (pointers.current.size < 2) pinch.current = null
      return
    }
    const start = drawStart.current
    const drawn = rectRef.current
    drawStart.current = null
    if (start === null || drawn === null) return
    // 너무 작은 사각형은 손이 스친 것으로 본다
    if (drawn.width < 0.02 || drawn.height < 0.005) {
      setRect(null)
      return
    }
    void runRead(drawn)
  }

  async function runRead(region: Region): Promise<void> {
    const seq = ++readSeq.current
    setState({ status: 'reading' })
    try {
      const value = await read(region)
      if (seq !== readSeq.current) return
      setState(value === null ? { status: 'failed', message: '이 영역에서 값을 못 읽었어요. 조금 넓게 다시 그어 주세요.' } : { status: 'read', value })
    } catch (err) {
      if (seq !== readSeq.current) return
      setState({ status: 'failed', message: `읽지 못했어요. ${err instanceof Error ? err.message : ''}` })
    }
  }

  function reset(): void {
    readSeq.current++
    setRect(null)
    setState({ status: 'idle' })
  }

  return (
    <div className="region-picker" role="dialog" aria-modal="true" aria-label={`${REGION_FIELD_LABEL[field]} 영역 지정`}>
      <header className="region-bar">
        <button type="button" className="icon-button" aria-label="닫기" onClick={onClose}>
          <Icon name="close" />
        </button>
        <div className="region-title">
          <strong>{REGION_FIELD_LABEL[field]}</strong> 다시 읽기
        </div>
        <span className="icon-button-spacer" />
      </header>
      <div
        ref={stageRef}
        className="region-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className="region-canvas" style={{ transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.scale})` }}>
          {/* 사각형 좌표는 사진 크기 기준(0~1)이라 사진과 같은 크기의 틀 안에 놓는다 */}
          <div className="region-image">
            <img ref={imageRef} src={imageUrl} alt="영수증 사진" draggable={false} />
            {rect !== null && (
              <div
                className="region-rect"
                style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` }}
              />
            )}
          </div>
        </div>
      </div>
      <footer className="region-footer" aria-live="polite">
        {state.status === 'idle' && <p className="region-hint">{REGION_FIELD_LABEL[field]}이 있는 줄을 손가락으로 그어 주세요. 두 손가락으로 키울 수 있어요.</p>}
        {state.status === 'reading' && <p className="region-hint">읽는 중…</p>}
        {state.status === 'failed' && <p className="region-hint">{state.message}</p>}
        {state.status === 'read' && (
          <p className="region-value">
            읽은 값 <strong className="num">{state.value.display}</strong>
          </p>
        )}
        <div className="button-row">
          <button type="button" className="text-button" onClick={reset} disabled={rect === null}>
            다시 그리기
          </button>
          <button type="button" className="primary-button" disabled={state.status !== 'read'} onClick={() => state.status === 'read' && onApply(state.value)}>
            적용
          </button>
        </div>
      </footer>
    </div>
  )
}
