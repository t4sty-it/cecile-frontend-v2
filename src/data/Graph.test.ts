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
