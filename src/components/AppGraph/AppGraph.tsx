import { Edge } from '@/data/Edge'
import { Node } from '@/data/Node'
import AppGraphEdge from './AppGraphEdge'

import './AppGraph.scss'
import AppNode from '@/components/AppNode/AppNode'
import AppParam, { ParamConnector } from '@/components/AppParam/AppParam'
import { Param } from '@/data/Param'
import { Graph } from '@/data/Graph'
import { Point } from '@/data/Point'
import { RefObject, useMemo, useState } from 'react'
import { useConnectionEvents } from './useConnectionEvents'
import { useSelectionStore } from '@/contexts/SelectionContext'
import { useSelectionEvents } from './useSelectionEvents'
import { useMidiInputNames } from '@/hooks/useMidiInputNames'
import { useAudioInputNames } from '@/hooks/useAudioInputNames'
import { isGroup } from '@/lib/group'
import { evalParamInput } from '@/lib/lang/exec'
import { formatValue } from '@/lib/lang/units'
import { edgeKey } from '@/lib/id'
import { layoutCssVars } from '@/data/layout'
import { canvasPoint } from '@/utils/canvasPoint'

// room left past the last node, so there is always somewhere to drag it to
const CANVAS_MARGIN = 200

export default function AppGraph({
  nodes,
  params,
  edges,
  onMoveNodes,
  onMoveNodesEnd,
  onDeleteNode,
  onToggleConnection,
  onUpdateParam,
  onEnterGroup,
  onToggleOutputs,
  onRelabelNode,
  nodeProblem = () => undefined,
  canvasRef,
}: {
  nodes: Node[],
  params: Param[],
  edges: Edge[],
  onUpdateParam: (id: string, value: string | number | File, written?: string) => void,
  onMoveNodes: (nodeIds: string[], delta: Point) => void,
  onMoveNodesEnd: () => void,
  onDeleteNode: (nodeId: string) => void,
  onToggleConnection: (src: Param, dst: Param) => void,
  onEnterGroup: (nodeId: string) => void,
  onToggleOutputs: (nodeId: string) => void,
  onRelabelNode: (nodeId: string, label: string | undefined) => void,
  // why a node can't run (e.g. its module failed to load), shown on the node
  nodeProblem?: (node: Node) => string | undefined,
  // the scrolling canvas, which client (screen) points are measured against
  canvasRef: RefObject<HTMLDivElement>,
}) {

  const graph = useMemo(() => new Graph(nodes, params, edges), [nodes, params, edges])

  const midiInputNames = useMidiInputNames(
    params.some(p => p.dynamicOptions === 'midi-input-device')
  )

  const audioInputNames = useAudioInputNames(
    params.some(p => p.dynamicOptions === 'audio-input-device')
  )

  const dynamicOptions = (param: Param) => {
    const names = param.dynamicOptions === 'midi-input-device' ? midiInputNames
      : param.dynamicOptions === 'audio-input-device' ? audioInputNames
      : undefined
    return names?.map(name => ({label: name, value: name}))
  }

  const {
    connectionStart,
    connectionStarted,
    startConnection,
    endConnection,
    cancelConnection
  } = useConnectionEvents(onToggleConnection)

  // only tracked during a wire drag or rubber-band selection, so plain mouse
  // moves don't re-render the canvas
  const [mouse, setMouse] = useState<Point>({x: 0, y: 0})
  const pointOf = (e: React.MouseEvent): Point => canvasPoint(canvasRef.current, {x: e.clientX, y: e.clientY})

  const { nodes: selectedNodes } = useSelectionStore()

  const move = (node: Node, delta: Point) => {
    onMoveNodes([node.id, ...selectedNodes], delta)
  }

  // a number field takes any param expression (`40ms`, `C4+7`), in the param's unit
  const onParamChange = (param: Param) => (value: string | File): boolean => {
    if (param.dataType == 'signal') throw new Error('Trying to update a signal param')
    const castedValue = param.dataType == 'number' && typeof value == 'string'
      ? evalParamInput(value, param.unit)
      : value
    if (castedValue == null) return false
    onUpdateParam(param.id, castedValue, param.dataType == 'number' && typeof value == 'string' ? value.trim() : undefined)
    return true
  }

  const paramText = (param: Param) =>
    param.dataType == 'file' ? (param.value as File | undefined)?.name
    : typeof param.value == 'number' ? param.written ?? formatValue(param.value, param.unit)
    : param.value?.toString()

  const {updateSelection, selectionStart, beginSelection, endSelection} = useSelectionEvents(nodes)
  const { remove: removeFromSelection } = useSelectionStore()
  const deleteNode = (nodeId: string) => {
    removeFromSelection(nodeId)
    onDeleteNode(nodeId)
  }

  // an input can take wires unless its value is only typed in
  const connectable = (param: Param) =>
    param.type == 'input' && param.dataType != 'string' && param.dataType != 'file'

  // the default inlet and outlet, drawn on the node's header
  const headerConnectors = (node: Node) => {
    const { input, output } = graph.headerParams(node)
    return {
      headerInput: input && connectable(input)
        ? <ParamConnector type='input' onMouseUp={() => endConnection(input)} />
        : undefined,
      headerOutput: output
        ? <ParamConnector type='output' onMouseDown={e => {
            setMouse(pointOf(e))
            startConnection(output)
          }} />
        : undefined,
    }
  }

  // collapsed outputs share one row: its wires all leave from there, but it
  // can't start a new one, since it wouldn't know which output to use
  const outputsOf = (node: Node) => {
    const outputs = graph.outputParams(node)
    if (node.outputsCollapsed && outputs.length > 1)
      return <AppParam name={`${outputs.length} outputs`} showInput={false} type='output' />

    return outputs.map(param =>
      <AppParam
        key={param.id}
        name={param.name}
        showInput={false}
        onMouseDown={e => {
          setMouse(pointOf(e))
          startConnection(param)
        }}
        type='output'
      />
    )
  }

  // A rubber-band drag must not select page text, which would hand Ctrl+C to
  // the browser instead of copying modules. Preventing the default also keeps
  // focus where it was, so the console input is blurred by hand.
  const onMouseDown: React.MouseEventHandler = e => {
    e.preventDefault()
    window.getSelection()?.removeAllRanges()
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setMouse(pointOf(e))
    beginSelection(pointOf(e))
  }

  const onMouseUp: React.MouseEventHandler = e => {
    cancelConnection()
    selectionStart && updateSelection(selectionStart, pointOf(e), {additive: e.shiftKey})
    endSelection()
  }

  const onMouseMove: React.MouseEventHandler = e => {
    if (connectionStarted() || selectionStart) {
      setMouse(pointOf(e))
    }
    if (selectionStart) {
      updateSelection(selectionStart, pointOf(e), {additive: e.shiftKey})
    }
  }

  const extent = graph.extent()

  return (
    <div className='app-graph' style={layoutCssVars}>
      <div className='app-graph__canvas'
        ref={canvasRef}
        style={{width: extent.x + CANVAS_MARGIN, height: extent.y + CANVAS_MARGIN}}
        onMouseDown={onMouseDown}
        onMouseUp={onMouseUp}
        onMouseMove={onMouseMove}
      >
        <svg className='app-graph__edges'>
          {edges?.map(edge =>
            <AppGraphEdge
              key={edgeKey(edge.src.id, edge.dst.id)}
              src={graph.edgeSrcPos(edge)}
              dst={graph.edgeDstPos(edge)}
            />
          )}

          {connectionStarted() &&
            <AppGraphEdge
              src={graph.paramOffsetPosition(connectionStart!)}
              dst={mouse}
            />
          }
        </svg>

        <div className="app-graph__nodes" onMouseDown={e => e.stopPropagation()}>
          {nodes?.map(node => 
            <AppNode
              key={node.id}
              id={node.id}
              name={node.name}
              label={node.label}
              problem={nodeProblem(node)}
              {...headerConnectors(node)}
              
              inputParams={graph.inputParams(node).map(param =>
                <AppParam
                  key={param.id}
                  name={param.name}
                  value={paramText(param)}
                  dataType={param.dataType}
                  options={dynamicOptions(param) ?? param.options}
                  showInput={param.dataType != 'signal'}
                  connectable={connectable(param)}
                  onMouseUp={() => endConnection(param)}
                  onChange={onParamChange(param)}
                  type='input'
                />
              )}
              
              outputParams={outputsOf(node)}

              outputsCollapsed={node.outputsCollapsed}

              onToggleOutputs={graph.outputParams(node).length > 1
                ? () => onToggleOutputs(node.id)
                : undefined}

              onMove={(point: Point) => move(node, point)}

              onMoveEnd={onMoveNodesEnd}

              onDelete={() => deleteNode(node.id)}

              onRelabel={label => onRelabelNode(node.id, label)}

              onOpen={isGroup(node) ? () => onEnterGroup(node.id) : undefined}

              onDoubleClick={isGroup(node) ? () => onEnterGroup(node.id) : undefined}
              
              style={{
                left: node.position.x,
                top: node.position.y,
              }}
            />
          )}
        </div>

        {selectionStart &&
          <svg
            className='app-graph__selection'
          >
            <rect
              stroke='white'
              strokeWidth={1}
              fill='white'
              fillOpacity={0.25}
              x={Math.min(selectionStart!.x, mouse.x)} y={Math.min(selectionStart!.y, mouse.y)}
              width={Math.abs(mouse.x - selectionStart!.x)}
              height={Math.abs(mouse.y - selectionStart!.y)}
              style={{zIndex: 999}}
            />
          </svg>
          }
      </div>
    </div>
  )
}