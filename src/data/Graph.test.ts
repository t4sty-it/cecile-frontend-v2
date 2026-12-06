import { test, expect } from 'bun:test'
import { Graph } from './Graph'
import { Param } from './Param'
import { NODE_PADDING_BOTTOM as B, NODE_PADDING_TOP as T, NODE_WIDTH as W, PARAM_ROW_HEIGHT as R } from './layout'

// the center of a node's row (0 is the header)
const rowY = (row: number) => T + R * row + R / 2

const param = (id: string, type: Param['type']): Param =>
  ({ id, parentId: 'n', name: id, type, dataType: 'signal' })

test('params are laid out one per row, inputs before outputs', () => {
  // definition order deliberately interleaves an output among the inputs
  const params = [param('in', 'input'), param('out', 'output'), param('p', 'param')]
  const graph = new Graph([{ id: 'n', name: 'x', position: { x: 100, y: 50 } }], params, [])

  expect(graph.paramOffset(params[0])).toEqual({ x: 0, y: rowY(1) })
  expect(graph.paramOffset(params[2])).toEqual({ x: 0, y: rowY(2) })
  expect(graph.paramOffset(params[1])).toEqual({ x: W, y: rowY(3) })
  expect(graph.paramOffsetPosition(params[1])).toEqual({ x: 100 + W, y: 50 + rowY(3) })
})

test('collapsed outputs all sit on the first output row', () => {
  const params = [param('in', 'input'), param('o1', 'output'), param('o2', 'output'), param('o3', 'output')]
  const graph = new Graph([{ id: 'n', name: 'x', position: { x: 0, y: 0 }, outputsCollapsed: true }], params, [])

  const row = rowY(2)
  expect(params.slice(1).map(p => graph.paramOffset(p))).toEqual([
    { x: W, y: row }, { x: W, y: row }, { x: W, y: row },
  ])
})

test("a param whose node isn't in the graph doesn't break listing the others", () => {
  const params = [param('in', 'input'), { ...param('orphan', 'input'), parentId: 'gone' }]
  const graph = new Graph([{ id: 'n', name: 'x', position: { x: 0, y: 0 } }], params, [])

  expect(graph.inputParams(graph.nodes[0]).map(p => p.id)).toEqual(['in'])
  expect(graph.outputParams(graph.nodes[0])).toEqual([])
})

test('the extent reaches the far corner of the farthest nodes', () => {
  const params = [param('in', 'input'), param('o1', 'output'), param('o2', 'output')]
  const nodes = [
    { id: 'n', name: 'x', position: { x: 0, y: 400 }, outputsCollapsed: true },
    { id: 'm', name: 'y', position: { x: 600, y: 0 } },
  ]
  // n: header + an input row + one shared output row; m has no params
  expect(new Graph(nodes, params, []).extent()).toEqual({ x: 600 + W, y: 400 + T + R * 3 + B })
  expect(new Graph([], [], []).extent()).toEqual({ x: 0, y: 0 })
})

test('the default inlet and outlet sit on the header, the other params below it', () => {
  const named = (id: string, name: string, type: Param['type']): Param => ({ ...param(id, type), name })
  const params = [
    named('i', 'input', 'input'), named('f', 'freq', 'input'),
    named('o', 'output', 'output'), named('n', 'note', 'output'),
  ]
  const node = { id: 'n', name: 'x', position: { x: 0, y: 0 } }
  const graph = new Graph([node], params, [])

  expect(graph.paramOffset(params[0])).toEqual({ x: 0, y: rowY(0) })
  expect(graph.paramOffset(params[2])).toEqual({ x: W, y: rowY(0) })
  expect(graph.paramOffset(params[1])).toEqual({ x: 0, y: rowY(1) })
  expect(graph.paramOffset(params[3])).toEqual({ x: W, y: rowY(2) })
  expect(graph.headerParams(node)).toEqual({ input: params[0], output: params[2] })
  expect(graph.inputParams(node).map(p => p.id)).toEqual(['f'])
  expect(graph.outputParams(node).map(p => p.id)).toEqual(['n'])
  // header + two rows
  expect(graph.extent()).toEqual({ x: W, y: T + R * 3 + B })
})

test('only one default inlet fits on the header', () => {
  const named = (id: string): Param => ({ ...param(id, 'input'), name: 'input' })
  const params = [named('a'), named('b')]
  const graph = new Graph([{ id: 'n', name: 'x', position: { x: 0, y: 0 } }], params, [])

  expect(graph.paramOffset(params[0])).toEqual({ x: 0, y: rowY(0) })
  expect(graph.paramOffset(params[1])).toEqual({ x: 0, y: rowY(1) })
})
