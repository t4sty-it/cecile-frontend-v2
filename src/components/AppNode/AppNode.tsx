import { useSelectionStore } from '@/contexts/SelectionContext'
import { Point } from '@/data/Point'
import { useLatest } from '@/hooks/useLatest'
import { cssClasses } from '@/utils/cssClasses'
import { CSSProperties, ReactNode, useEffect, useRef, useState } from 'react'
import './AppNode.scss'

export default function AppNode({
  id,
  name,
  label,
  inputParams,
  outputParams,
  outputsCollapsed = false,
  onToggleOutputs,
  style,
  onMove,
  onMoveEnd,
  onDelete,
  onDoubleClick,
}: {
  id: string,
  name: string,
  label?: string,
  inputParams?: ReactNode,
  outputParams?: ReactNode,
  outputsCollapsed?: boolean,
  // the toggle is only shown when given
  onToggleOutputs?: () => void,
  style?: CSSProperties,
  onMove?: (delta: Point) => void,
  onMoveEnd?: () => void,
  onDelete?: () => void,
  onDoubleClick?: () => void,
}) {

  const ref = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState<Point>({x: 0, y: 0})
  const prev = useRef<Point>({x: 0, y: 0})
  const [dragging, setDragging] = useState(false)
  const startDrag: React.MouseEventHandler = (e) => {
    const o: Point = {
      x: (ref.current?.offsetLeft ?? 0) - e.clientX,
      y: (ref.current?.offsetTop ?? 0) - e.clientY,
    }
    setOffset(o)
    prev.current = {
      x: e.clientX + o.x,
      y: e.clientY + o.y,
    }
    setDragging(true)
  }
  const drag = (e: MouseEvent) => {
    const cur: Point = {
      x: e.clientX + offset.x,
      y: e.clientY + offset.y,
    } 
    const delta: Point = {
      x: cur.x - prev.current.x,
      y: cur.y - prev.current.y
    }
    
    onMove &&
    onMove(delta)
    prev.current = {...cur}
    
  }
  const dragRef = useLatest(drag)
  const onMoveEndRef = useLatest(onMoveEnd)
  useEffect(() => {
    if (!dragging) return

    const onMouseMove = (e: MouseEvent) => dragRef.current(e)
    const stopDrag = () => {
      setDragging(false)
      onMoveEndRef.current?.()
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', stopDrag)

    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', stopDrag)
    }
  }, [dragging, dragRef, onMoveEndRef])


  const {nodes} = useSelectionStore()
  const isSelected = nodes.includes(id)
  const cx = cssClasses('app-node', isSelected && 'app-node--selected')

  return (
    <div ref={ref} className={cx} style={style} onMouseDown={startDrag} onDoubleClick={onDoubleClick}>
      <div className="app-node__header">
        <div className="app-node__name">{name}</div>
        {label &&
          <>
            <div className="app-node__separator">:</div>
            <div className="app-node__label">{label}</div>
          </>
        }
        <div className="app-node__actions">
          <button className='app-node-action icon-button' onClick={onDelete}>🗑</button>
        </div>
      </div>
      <div className="app-node__params app-node__params--input">{inputParams}</div>
      <div className="app-node__params app-node__params--output">
        {onToggleOutputs &&
          <button
            className="app-node__outputs-toggle"
            title={outputsCollapsed ? 'Show all outputs' : 'Collapse outputs'}
            onMouseDown={e => e.stopPropagation()}
            onDoubleClick={e => e.stopPropagation()}
            onClick={onToggleOutputs}
          >
            {outputsCollapsed ? '▸' : '▾'}
          </button>
        }
        {outputParams}
      </div>
    </div>
  )
}