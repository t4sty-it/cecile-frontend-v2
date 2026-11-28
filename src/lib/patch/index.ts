import { isNode, Node } from "@/data/Node"
import { isParam, Param } from "@/data/Param"
import { GraphData } from "@/lib/group"
import { Definitions } from "@/lib/lang"
import { Imports, ModuleRef } from "@/lib/modules/registry"
import { invalidModule } from "@/lib/modules/spec"

// everything that makes up a patch: the graph, the group templates defined
// from the console and the external modules it imports
export type Patch = GraphData & { definitions: Definitions, modules: Imports }

export const emptyPatch: Patch = { nodes: [], params: [], edges: [], definitions: {}, modules: {} }

// File values can't be serialized, so file params are saved empty
type SavedParam = Omit<Param, 'value'> & { value?: number | string }

// JSON-safe: edges reference params by id instead of embedding them
export type SavedPatch = {
  version: 2
  nodes: Node[]
  params: SavedParam[]
  edges: { src: string, dst: string }[]
  definitions: Definitions
  // added in version 2
  modules: Imports
}

export class PatchError extends Error {}

export const toSaved = ({ nodes, params, edges, definitions, modules }: Patch): SavedPatch => ({
  version: 2,
  nodes,
  params: params.map(({ value, ...param }) =>
    value instanceof File ? param : { ...param, value }),
  edges: edges.map(e => ({ src: e.src.id, dst: e.dst.id })),
  definitions,
  modules,
})

const isModuleRef = (r: unknown): r is ModuleRef => {
  if (typeof r !== 'object' || r === null) return false
  const { package: pkg, version, kind, integrity } = r as Record<string, unknown>
  return typeof pkg === 'string' && typeof version === 'string' && typeof integrity === 'string' &&
    (kind === 'abstraction' || kind === 'worklet')
}

// validates, since the data may come from anywhere (an old or hand-edited file)
export const fromSaved = (data: unknown): Patch => {
  if (typeof data !== 'object' || data === null) throw new PatchError('Not a patch')
  const saved = data as Partial<Omit<SavedPatch, 'version'>> & { version?: unknown }
  // version 1 predates modules
  if (saved.version !== 1 && saved.version !== 2) throw new PatchError(`Unsupported patch version: ${saved.version}`)

  const { nodes, params, edges, definitions } = saved
  const modules = saved.version === 1 ? {} : saved.modules
  if (!Array.isArray(nodes) || !nodes.every(isNode)) throw new PatchError('Invalid nodes')
  if (!Array.isArray(params) || !params.every(isParam)) throw new PatchError('Invalid params')
  if (!Array.isArray(edges)) throw new PatchError('Invalid edges')
  if (typeof definitions !== 'object' || definitions === null) throw new PatchError('Invalid definitions')
  if (typeof modules !== 'object' || modules === null || !Object.values(modules).every(isModuleRef))
    throw new PatchError('Invalid modules')
  for (const [alias, ref] of Object.entries(modules)) {
    const invalid = invalidModule(ref.package, ref.version)
    if (invalid !== undefined) throw new PatchError(`Invalid module ${alias}: ${invalid}`)
  }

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
    modules,
  }
}
