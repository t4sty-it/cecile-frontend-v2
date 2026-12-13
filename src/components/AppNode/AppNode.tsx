import { useSelectionStore } from '@/contexts/SelectionContext'
import { Point } from '@/data/Point'
import { useLatest } from '@/hooks/useLatest'
import { cssClasses } from '@/utils/cssClasses'
import { CSSProperties, ReactNode, useEffect, useRef, useState } from 'react'
import { CollapseIcon, DeleteIcon, EditIcon, ExpandIcon, OpenIcon } from '@/components/icons'
import './AppNode.scss'

// same as the language's Identifier, so the label stays selectable with `$:label`
const isLabel = (s: string) => /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(s)

export default function AppNode({
  id,
  name,
  label,
  problem,
  headerInput,
  headerOutput,
  inputParams,
  outputParams,
  outputsCollapsed = false,
  onToggleOutputs,
  style,
  onMove,
  onMoveEnd,
  onDelete,
  onOpen,
  onDoubleClick,
  onRelabel,
}: {
  id: string,
  name: string,
  label?: string,
  // the node can't run, e.g. its module is missing: it's kept as a silent placeholder
  problem?: string,
  // the default inlet and outlet connectors, drawn on the header row
  headerInput?: ReactNode,
  headerOutput?: ReactNode,
  inputParams?: ReactNode,
  outputParams?: ReactNode,
  outputsCollapsed?: boolean,
  // the toggle is only shown when given
  onToggleOutputs?: () => void,
  style?: CSSProperties,
  onMove?: (delta: Point) => void,
  onMoveEnd?: () => void,
  onDelete?: () => void,
  // opens the node's subgraph; the button is only shown when given
  onOpen?: () => void,
  onDoubleClick?: () => void,
  // double-clicking the title edits the label when given; undefined clears it
  onRelabel?: (label: string | undefined) => void,
}) {

  // null when not editing
  const [draft, setDraft] = useState<string | null>(null)
  // Enter/Esc unmount the input, which may also fire blur: finish only once
  const editDone = useRef(false)
  const draftValid = draft === null || draft.trim() === '' || isLabel(draft.trim())
  const startEditing: React.MouseEventHandler = e => {
    if (!onRelabel) return
    // don't also enter the group
    e.stopPropagation()
    editDone.current = false
    setDraft(label ?? '')
  }
  const stopEditing = (commit: boolean) => {
    if (draft === null || editDone.current) return
    editDone.current = true
    const next = draft.trim()
    // an invalid label is dropped on blur
    if (commit && next === '' && label !== undefined) onRelabel?.(undefined)
    else if (commit && isLabel(next) && next !== label) onRelabel?.(next)
    setDraft(null)
  }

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
  const cx = cssClasses('app-node', isSelected && 'app-node--selected', problem && 'app-node--problem')

  return (
    <div ref={ref} className={cx} style={style} onMouseDown={startDrag} onDoubleClick={onDoubleClick}>
      <div className={cssClasses(
        "app-node__header",
        headerOutput != null && "app-node__header--output",
      )}>
        {headerInput}
        {headerOutput}
        <div
          className="app-node__title"
          title={onRelabel ? 'Double-click to edit the label' : undefined}
          onDoubleClick={startEditing}
        >
          <div className="app-node__name">{name}</div>
          {draft !== null
            ? <>
              <div className="app-node__separator">:</div>
              <input
                className={cssClasses('app-node__label-input', !draftValid && 'app-node__label-input--invalid')}
                autoFocus
                value={draft}
                placeholder="label"
                size={Math.max(draft.length, 5)}
                onChange={e => setDraft(e.target.value)}
                onMouseDown={e => e.stopPropagation()}
                onDoubleClick={e => e.stopPropagation()}
                onBlur={() => stopEditing(true)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && draftValid) stopEditing(true)
                  if (e.key === 'Escape') stopEditing(false)
                }}
              />
            </>
            : label &&
              <>
                <div className="app-node__separator">:</div>
                <div className="app-node__label">{label}</div>
              </>
          }
          {draft === null && onRelabel &&
            <div className="app-node__edit-label">
              <button
                className='app-node-action icon-button'
                title={label ? 'Edit label' : 'Add label'}
                onMouseDown={e => e.stopPropagation()}
                onDoubleClick={e => e.stopPropagation()}
                onClick={startEditing}
              ><EditIcon /></button>
            </div>
          }
        </div>
        <div className="app-node__actions">
          {onOpen &&
            <button
              className='app-node-action icon-button'
              title="Open"
              onMouseDown={e => e.stopPropagation()}
              onDoubleClick={e => e.stopPropagation()}
              onClick={onOpen}
            ><OpenIcon /></button>
          }
          <button className='app-node-action icon-button' title="Delete" onClick={onDelete}><DeleteIcon /></button>
        </div>
      </div>
      {problem &&
        <div className="app-node__problem" title={problem}>{problem}</div>
      }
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
            {outputsCollapsed ? <ExpandIcon /> : <CollapseIcon />}
          </button>
        }
        {outputParams}
      </div>
    </div>
  )
}