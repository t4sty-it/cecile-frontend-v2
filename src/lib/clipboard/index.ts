import { Edge } from "@/data/Edge"
import { Node } from "@/data/Node"
import { Param } from "@/data/Param"
import { Point } from "@/data/Point"
import { descendantIds, GraphData } from "@/lib/group"

// the copied nodes, their contents (for groups), params and the wires among them.
// `roots` are the copied nodes themselves, the ones a paste places
export type Clip = GraphData & { roots: string[] }

// wires to nodes left out of the copy are dropped; since edges crossing a group
// boundary go through ports, a copied group keeps exactly its inner wiring
export function copyNodes(graph: GraphData, ids: string[]): Clip | null {
  const roots = graph.nodes.filter(n => ids.includes(n.id)).map(n => n.id)
  if (roots.length === 0) return null
  const copied = new Set(descendantIds(graph.nodes, roots))
  const params = graph.params.filter(p => copied.has(p.parentId))
  return {
    roots,
    nodes: graph.nodes.filter(n => copied.has(n.id)),
    params,
    edges: graph.edges.filter(e => copied.has(e.src.parentId) && copied.has(e.dst.parentId)),
  }
}

// fresh ids throughout; the roots move into `parentId`, their centroid on
// `position`, while group contents keep their own layout
export function pasteNodes(clip: Clip, position: Point, parentId: string | undefined, newId: () => string): GraphData {
  const ids = new Map<string, string>()
  const idOf = (id: string) => {
    if (!ids.has(id)) ids.set(id, newId())
    return ids.get(id)!
  }

  const roots = clip.nodes.filter(n => clip.roots.includes(n.id))
  const shift = {
    x: position.x - roots.reduce((acc, n) => acc + n.position.x, 0) / roots.length,
    y: position.y - roots.reduce((acc, n) => acc + n.position.y, 0) / roots.length,
  }

  const nodes = clip.nodes.map((n): Node => clip.roots.includes(n.id)
    ? { ...n, id: idOf(n.id), parentId, position: { x: n.position.x + shift.x, y: n.position.y + shift.y } }
    : { ...n, id: idOf(n.id), parentId: idOf(n.parentId!) })
  const params = clip.params.map((p): Param => ({ ...p, id: idOf(p.id), parentId: idOf(p.parentId) }))
  const byId = new Map(params.map(p => [p.id, p]))
  const edges = clip.edges.map((e): Edge => ({ src: byId.get(idOf(e.src.id))!, dst: byId.get(idOf(e.dst.id))! }))

  return { nodes, params, edges }
}
