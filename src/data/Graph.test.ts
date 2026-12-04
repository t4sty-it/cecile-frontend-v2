import { test, expect } from 'bun:test'
import { Graph } from './Graph'
import { Param } from './Param'

const param = (id: string, type: Param['type']): Param =>
  ({ id, parentId: 'n', name: id, type, dataType: 'signal' })

test('params are laid out one per row, inputs before outputs', () => {
  // definition order deliberately interleaves an output among the inputs
  const params = [param('in', 'input'), param('out', 'output'), param('p', 'param')]
  const graph = new Graph([{ id: 'n', name: 'x', position: { x: 100, y: 50 } }], params, [])

  expect(graph.paramOffset(params[0])).toEqual({ x: 0, y: 8 + 25 + 12.5 })
  expect(graph.paramOffset(params[2])).toEqual({ x: 0, y: 8 + 50 + 12.5 })
  expect(graph.paramOffset(params[1])).toEqual({ x: 220, y: 8 + 75 + 12.5 })
  expect(graph.paramOffsetPosition(params[1])).toEqual({ x: 320, y: 50 + 8 + 75 + 12.5 })
})

test('collapsed outputs all sit on the first output row', () => {
  const params = [param('in', 'input'), param('o1', 'output'), param('o2', 'output'), param('o3', 'output')]
  const graph = new Graph([{ id: 'n', name: 'x', position: { x: 0, y: 0 }, outputsCollapsed: true }], params, [])

  const row = 8 + 50 + 12.5
  expect(params.slice(1).map(p => graph.paramOffset(p))).toEqual([
    { x: 220, y: row }, { x: 220, y: row }, { x: 220, y: row },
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
  expect(new Graph(nodes, params, []).extent()).toEqual({ x: 600 + 220, y: 400 + 8 + 25 * 3 })
  expect(new Graph([], [], []).extent()).toEqual({ x: 0, y: 0 })
})
