// S8 영역 지정 — 손가락에서 떨어진 점 두 개(시작·끝 모서리)로 사각형을 정하고(두 손가락은 확대·이동) 손을 떼면 그 부분만 다시 읽어 필드 하나를 채운다 (F-24, D-76)
import { useRef, useState } from 'react'
import type { Region } from '../ocr/engine.ts'
import type { RegionField, RegionValue } from '../receipt/region.ts'
import { REGION_FIELD_LABEL } from '../receipt/region.ts'
import { isTooSmall, movePoint, nearerCorner, rectFrom, screenDistance, type Corner, type Point } from '../receipt/regionPointer.ts'
import { Icon } from '../ui/icons.tsx'

type ReadState = { status: 'idle' } | { status: 'reading' } | { status: 'read'; value: RegionValue } | { status: 'failed'; message: string }

type Corners = { start: Point | null; end: Point | null }

const NO_POINTS: Corners = { start: null, end: null }
const MIN_SCALE = 1
const MAX_SCALE = 6
/** 점을 손가락보다 이만큼(px) 위에 띄운다 */
const POINTER_LIFT = 56
/** 고칠 때 모서리 점이 손가락 위 자리에서 이만큼(px) 안이면 그 점을 그대로 끌고, 멀면(확대해서 화면 밖 등) 손가락 위로 불러온다 */
const GRAB_RADIUS = 80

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
  // 지금 끌고 있는 모서리와 손가락의 마지막 화면 위치 — 점은 손가락이 움직인 만큼만 따라간다.
  // before 는 끌기 전 점이다. 두 번째 손가락이 닿으면(확대) 첫 손가락이 옮긴 점을 이것으로 되돌린다
  const drag = useRef<{ corner: Corner; last: Point; before: Corners } | null>(null)
  const pinch = useRef<{ dist: number; mid: Point; scale: number; tx: number; ty: number } | null>(null)
  const [view, setView] = useState({ scale: 1, tx: 0, ty: 0 })
  // 손을 뗄 때 마지막 점을 바로 읽으려고 값을 ref 에도 둔다(상태는 다음 그리기에서야 바뀐다)
  const [points, setPointsState] = useState<Corners>(NO_POINTS)
  const pointsRef = useRef<Corners>(NO_POINTS)
  const setPoints = (next: Corners): void => {
    pointsRef.current = next
    setPointsState(next)
  }
  const [active, setActive] = useState<Corner | null>(null)
  const [state, setState] = useState<ReadState>({ status: 'idle' })
  const readSeq = useRef(0)

  function imageSize(): { width: number; height: number } {
    const box = imageRef.current?.getBoundingClientRect()
    return box === undefined ? { width: 0, height: 0 } : { width: box.width, height: box.height }
  }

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
    // 확대하려고 두 손가락을 대는 사이 첫 손가락이 찍거나 옮긴 점은 없던 일로 한다
    if (drag.current !== null) setPoints(drag.current.before)
    drag.current = null
    setActive(null)
    const mid = toStage({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid, ...view }
  }

  function onPointerDown(e: React.PointerEvent): void {
    e.currentTarget.setPointerCapture(e.pointerId)
    const finger = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, finger)
    if (pointers.current.size === 1) {
      readSeq.current++
      setState({ status: 'idle' })
      const before = pointsRef.current
      const { start, end } = before
      // 점은 늘 손가락 조금 위에서 시작한다. 확대·이동한 뒤에도 점이 화면 밖 엉뚱한 곳에 있지 않게 한다
      const lifted = toImage({ x: finger.x, y: finger.y - POINTER_LIFT })
      let corner: Corner
      if (start === null) {
        setPoints({ start: lifted, end: null })
        corner = 'start'
      } else if (end === null) {
        setPoints({ start, end: lifted })
        corner = 'end'
      } else {
        const size = imageSize()
        corner = nearerCorner(lifted, start, end, size)
        if (screenDistance(before[corner] ?? lifted, lifted, size) > GRAB_RADIUS) setPoints({ ...before, [corner]: lifted })
      }
      drag.current = { corner, last: finger, before }
      setActive(corner)
    } else if (pointers.current.size === 2) {
      // 두 번째 손가락이 닿으면 점 옮기기를 멈추고 확대·이동으로 바꾼다
      startPinch()
    }
  }

  function onPointerMove(e: React.PointerEvent): void {
    if (!pointers.current.has(e.pointerId)) return
    const finger = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, finger)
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
    const d = drag.current
    if (d === null) return
    const current = pointsRef.current[d.corner]
    if (current === null) return
    const moved = movePoint(current, finger.x - d.last.x, finger.y - d.last.y, imageSize())
    d.last = finger
    setPoints({ ...pointsRef.current, [d.corner]: moved })
  }

  function onPointerUp(e: React.PointerEvent): void {
    pointers.current.delete(e.pointerId)
    if (pinch.current !== null) {
      if (pointers.current.size < 2) pinch.current = null
      return
    }
    if (drag.current === null) return
    drag.current = null
    setActive(null)
    const { start, end } = pointsRef.current
    // 시작점만 놓았으면 끝점을 기다린다
    if (start === null || end === null) return
    const drawn = rectFrom(start, end)
    if (isTooSmall(drawn)) {
      setPoints({ start, end: null })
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
      setState(value === null ? { status: 'failed', message: '이 영역에서 값을 못 읽었어요. 점을 끌어 조금 넓혀 주세요.' } : { status: 'read', value })
    } catch (err) {
      if (seq !== readSeq.current) return
      setState({ status: 'failed', message: `읽지 못했어요. ${err instanceof Error ? err.message : ''}` })
    }
  }

  function reset(): void {
    readSeq.current++
    setPoints(NO_POINTS)
    setState({ status: 'idle' })
  }

  const rect = points.start !== null && points.end !== null ? rectFrom(points.start, points.end) : null
  const idleHint =
    points.start === null
      ? `화면에 손가락을 대면 위에 점이 떠요. 문질러서 점을 ${REGION_FIELD_LABEL[field]} 줄의 한쪽 모서리에 맞추고 손을 떼세요. 두 손가락으로 키울 수 있어요.`
      : points.end === null
        ? '이제 반대쪽 모서리 근처에 손가락을 대고 문질러 맞춘 뒤 손을 떼세요.'
        : '고칠 모서리 근처에 손가락을 대고 끌면 그 점이 따라와요.'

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
            {(['start', 'end'] as const).map((corner) => {
              const p = points[corner]
              if (p === null) return null
              return (
                <div
                  key={corner}
                  className={`region-point${active === corner ? ' is-active' : ''}`}
                  // 사진과 같이 확대되지 않게 거꾸로 줄여 늘 같은 크기로 보인다
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, transform: `translate(-50%, -50%) scale(${1 / view.scale})` }}
                />
              )
            })}
          </div>
        </div>
      </div>
      <footer className="region-footer" aria-live="polite">
        {state.status === 'idle' && <p className="region-hint">{idleHint}</p>}
        {state.status === 'reading' && <p className="region-hint">읽는 중…</p>}
        {state.status === 'failed' && <p className="region-hint">{state.message}</p>}
        {state.status === 'read' && (
          <p className="region-value">
            읽은 값 <strong className="num">{state.value.display}</strong>
          </p>
        )}
        <div className="button-row">
          <button type="button" className="text-button" onClick={reset} disabled={points.start === null}>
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
