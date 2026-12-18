// 아래에서 올라오는 두 단계 시트 — 처음엔 내용만큼 낮게, 손잡이를 위로 밀거나 누르면 화면 가까이 높게 펼친다. 아래로 밀면 접고, 접힌 채 밀면 닫는다 (D-95)
import { useEffect, useRef, useState } from 'react'

type Props = {
  /** 화면 읽기 프로그램이 읽는 시트 이름 */
  label: string
  expanded: boolean
  onExpandedChange: (expanded: boolean) => void
  onClose: () => void
  children: React.ReactNode
}

/** 이만큼 넘게 끌어야 펼치기·접기·닫기로 친다 */
const DRAG_STEP = 48

export function BottomSheet({ label, expanded, onExpandedChange, onClose, children }: Props): React.JSX.Element {
  const [drag, setDrag] = useState(0)
  const startY = useRef<number | null>(null)
  // 끌었으면 손을 뗄 때 따라오는 click 은 펼치기·접기로 치지 않는다
  const dragged = useRef(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // 계산기 자판이 열려 있으면 Esc 는 자판만 닫는다
      if (e.key === 'Escape' && document.querySelector('.keypad-sheet') === null) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function end(): void {
    if (startY.current === null) return
    startY.current = null
    if (drag < -DRAG_STEP) onExpandedChange(true)
    else if (drag > DRAG_STEP) {
      if (expanded) onExpandedChange(false)
      else onClose()
    }
    setDrag(0)
  }

  // 위로는 조금만 따라오고(펼쳐질 자리를 미리 보이는 정도) 아래로는 손가락을 그대로 따라온다
  const shift = Math.max(drag, -24)
  return (
    <>
      <div className="sheet-scrim" onClick={onClose} aria-hidden="true" />
      <div
        className={`bottom-sheet${expanded ? ' is-expanded' : ''}${drag !== 0 ? ' is-dragging' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        style={shift !== 0 ? { transform: `translateY(${shift}px)` } : undefined}
      >
        <button
          type="button"
          className="sheet-grab"
          aria-label={expanded ? '세부 입력 접기' : '세부 입력 펼치기'}
          aria-expanded={expanded}
          onPointerDown={(e) => {
            startY.current = e.clientY
            dragged.current = false
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (startY.current === null) return
            const dy = e.clientY - startY.current
            if (Math.abs(dy) > 6) dragged.current = true
            setDrag(dy)
          }}
          onPointerUp={end}
          onPointerCancel={() => {
            startY.current = null
            setDrag(0)
          }}
          onClick={() => {
            if (!dragged.current) onExpandedChange(!expanded)
            dragged.current = false
          }}
        />
        {children}
      </div>
    </>
  )
}
