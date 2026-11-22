import { isNode, Node } from "@/data/Node"
import { isParam, Param } from "@/data/Param"
import { GraphData } from "@/lib/group"
import { Definitions } from "@/lib/lang"
import { Imports } from "@/lib/modules/registry"

// everything that makes up a patch: the graph, the group templates defined
// from the console and the external modules it imports
export type Patch = GraphData & { definitions: Definitions, modules: Imports }

export const emptyPatch: Patch = { nodes: [], params: [], edges: [], definitions: {}, modules: {} }

// File values can't be serialized, so file params are saved empty
type SavedParam = Omit<Param, 'value'> & { value?: number | string }

// JSON-safe: edges reference params by id instead of embedding them
export type SavedPatch = {
  version: 1
  nodes: Node[]
  params: SavedParam[]
  edges: { src: string, dst: string }[]
  definitions: Definitions
}

export class PatchError extends Error {}

export const toSaved = ({ nodes, params, edges, definitions }: Patch): SavedPatch => ({
  version: 1,
  nodes,
  params: params.map(({ value, ...param }) =>
    value instanceof File ? param : { ...param, value }),
  edges: edges.map(e => ({ src: e.src.id, dst: e.dst.id })),
  definitions,
})

// validates, since the data may come from anywhere (an old or hand-edited file)
export const fromSaved = (data: unknown): Patch => {
  if (typeof data !== 'object' || data === null) throw new PatchError('Not a patch')
  const saved = data as Partial<SavedPatch>
  if (saved.version !== 1) throw new PatchError(`Unsupported patch version: ${saved.version}`)

  const { nodes, params, edges, definitions } = saved
  if (!Array.isArray(nodes) || !nodes.every(isNode)) throw new PatchError('Invalid nodes')
  if (!Array.isArray(params) || !params.every(isParam)) throw new PatchError('Invalid params')
  if (!Array.isArray(edges)) throw new PatchError('Invalid edges')
  if (typeof definitions !== 'object' || definitions === null) throw new PatchError('Invalid definitions')

  const nodeIds = new Set(nodes.map(n => n.id))
  const orphan = params.find(p => !nodeIds.has(p.parentId))
  if (orphan) throw new PatchError(`Param ${orphan.id} belongs to a missing node`)

  const paramById = new Map(params.map(p => [p.id, p]))
  const param = (id: unknown) => {
    const p = typeof id === 'string' ? paramById.get(id) : undefined
    if (p === undefined) throw new PatchError(`Edge references a missing param: ${id}`)
    return p
  }

  return {
    nodes,
    params,
    edges: edges.map(e => ({ src: param(e?.src), dst: param(e?.dst) })),
    definitions,
    // not saved yet
    modules: {},
  }
}
