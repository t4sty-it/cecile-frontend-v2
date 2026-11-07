import { describe, expect, test } from "bun:test"
import { Edge } from "@/data/Edge"
import { Node } from "@/data/Node"
import { Param } from "@/data/Param"
import { GraphData } from "@/lib/group"
import { copyNodes, pasteNodes } from "."

const node = (id: string, parentId?: string, x = 0, y = 0): Node =>
  ({ id, name: id, position: { x, y }, parentId })

const param = (id: string, parentId: string, type: Param['type']): Param =>
  ({ id, parentId, name: type, type, dataType: 'signal' })

const io = (id: string) => [param(`${id}.in`, id, 'input'), param(`${id}.out`, id, 'output')]

const edge = (src: string, dst: string, params: Param[]): Edge => ({
  src: params.find(p => p.id === `${src}.out`)!,
  dst: params.find(p => p.id === `${dst}.in`)!,
})

const counter = () => {
  let i = 0
  return () => `new${i++}`
}

// a > b > c, plus group g holding x
const params = [...io('a'), ...io('b'), ...io('c'), ...io('x')]
const graph: GraphData = {
  nodes: [node('a', undefined, 0, 0), node('b', undefined, 100, 0), node('c'), { ...node('g', undefined, 50, 50), group: true }, node('x', 'g', 7, 7)],
  params,
  edges: [edge('a', 'b', params), edge('b', 'c', params)],
}

describe('copyNodes', () => {
  test('keeps only the wires among copied nodes', () => {
    const clip = copyNodes(graph, ['a', 'b'])!
    expect(clip.nodes.map(n => n.id)).toEqual(['a', 'b'])
    expect(clip.params.map(p => p.id)).toEqual(['a.in', 'a.out', 'b.in', 'b.out'])
    expect(clip.edges.map(e => `${e.src.id}>${e.dst.id}`)).toEqual(['a.out>b.in'])
  })

  test('takes the contents of groups along', () => {
    const clip = copyNodes(graph, ['g'])!
    expect(clip.roots).toEqual(['g'])
    expect(clip.nodes.map(n => n.id)).toEqual(['g', 'x'])
  })

  test('nothing to copy', () => {
    expect(copyNodes(graph, ['missing'])).toBeNull()
  })
})

describe('pasteNodes', () => {
  test('fresh ids, wires point at the new params', () => {
    const pasted = pasteNodes(copyNodes(graph, ['a', 'b'])!, { x: 0, y: 0 }, undefined, counter())
    const ids = [...pasted.nodes, ...pasted.params].map(x => x.id)
    expect(ids.some(id => graph.nodes.some(n => n.id === id) || graph.params.some(p => p.id === id))).toBe(false)
    expect(new Set(ids).size).toBe(ids.length)
    const [e] = pasted.edges
    expect(pasted.params).toContain(e.src)
    expect(pasted.params).toContain(e.dst)
    expect(pasted.nodes.find(n => n.id === e.src.parentId)!.name).toBe('a')
    expect(pasted.nodes.find(n => n.id === e.dst.parentId)!.name).toBe('b')
  })

  test('centers the roots on the position, in the target group', () => {
    const pasted = pasteNodes(copyNodes(graph, ['a', 'b'])!, { x: 500, y: 300 }, 'h', counter())
    expect(pasted.nodes.map(n => n.position)).toEqual([{ x: 450, y: 300 }, { x: 550, y: 300 }])
    expect(pasted.nodes.every(n => n.parentId === 'h')).toBe(true)
  })

  test('group contents follow the new group and keep their layout', () => {
    const pasted = pasteNodes(copyNodes(graph, ['g'])!, { x: 0, y: 0 }, undefined, counter())
    const [g, x] = pasted.nodes
    expect(g.group).toBe(true)
    expect(x.parentId).toBe(g.id)
    expect(x.position).toEqual({ x: 7, y: 7 })
    expect(pasted.params.every(p => p.parentId === x.id)).toBe(true)
  })
})
