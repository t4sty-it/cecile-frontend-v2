import { Edge, ParamRef } from "./Edge"
import { Node } from "./Node"
import { Param } from "./Param"
import { Point } from "./Point"
import { NODE_PADDING_TOP, NODE_WIDTH, PARAM_ROW_HEIGHT, isHeaderParam, nodeHeight } from "./layout"

// the row of a param drawn on the header (see isHeaderParam)
const HEADER_ROW = -1

export class Graph {
  constructor(
    public nodes: Node[],
    public params: Param[],
    public edges: Edge[]){
      this.nodeCache = Object.fromEntries(
        nodes.map(n => [n.id, n])
      )
      // the default inlet and outlet sit on the header; the other params are
      // rendered below it, inputs first, then outputs, one per row; a node
      // with collapsed outputs shows them all on its first output row
      const rows = [
        ...params.filter(p => p.type !== 'output'),
        ...params.filter(p => p.type === 'output'),
      ]
      const rowCount: Record<string, number> = {}
      const firstOutputRow: Record<string, number> = {}
      for (const p of rows) {
        // only one per side fits on the header (group pins can share a name)
        const header = this.headerByNode.get(p.parentId) ?? {}
        const side = p.type as 'input' | 'output'
        if (isHeaderParam(p) && !header[side]) {
          this.rowCache[p.id] = HEADER_ROW
          this.headerByNode.set(p.parentId, { ...header, [side]: p })
          continue
        }
        const row = rowCount[p.parentId] ?? 0
        if (p.type === 'output') firstOutputRow[p.parentId] ??= row
        this.rowCache[p.id] = p.type === 'output' && this.nodeCache[p.parentId]?.outputsCollapsed
          ? firstOutputRow[p.parentId]
          : row
        rowCount[p.parentId] = row + 1
        this.rowsByNode[p.parentId] = Math.max(this.rowsByNode[p.parentId] ?? 0, this.rowCache[p.id] + 1)

        const byNode = p.type === 'output' ? this.outputsByNode : this.inputsByNode
        const list = byNode.get(p.parentId)
        if (list) list.push(p)
        else byNode.set(p.parentId, [p])
      }
    }

  private nodeCache: Record<string, Node> = {}
  private rowCache: Record<string, number> = {}
  // how many param rows each node shows below its header (collapsed outputs share one)
  private rowsByNode: Record<string, number> = {}
  // each node's params, in order: looked up for every node on every render
  private inputsByNode = new Map<string, Param[]>()
  private outputsByNode = new Map<string, Param[]>()
  private headerByNode = new Map<string, { input?: Param, output?: Param }>()

  // the box the nodes cover, or undefined without nodes
  public bounds(): { min: Point, max: Point } | undefined {
    if (this.nodes.length === 0) return undefined
    const min = { x: Infinity, y: Infinity }
    const max = { x: -Infinity, y: -Infinity }
    for (const n of this.nodes) {
      min.x = Math.min(min.x, n.position.x)
      min.y = Math.min(min.y, n.position.y)
      max.x = Math.max(max.x, n.position.x + NODE_WIDTH)
      max.y = Math.max(max.y, n.position.y + nodeHeight(this.rowsByNode[n.id] ?? 0))
    }
    return { min, max }
  }

  // the bottom-right corner of the area the nodes cover, from the origin
  public extent(): Point {
    const max = this.bounds()?.max
    return { x: Math.max(0, max?.x ?? 0), y: Math.max(0, max?.y ?? 0) }
  }

  public parentNode(param: ParamRef) {
    return this.nodeCache[param.parentId]
  }

  // inputs and params drawn below the header
  public inputParams(node: Node): Param[] {
    return this.inputsByNode.get(node.id) ?? []
  }

  // outputs drawn below the header
  public outputParams(node: Node): Param[] {
    return this.outputsByNode.get(node.id) ?? []
  }

  // the default inlet and outlet, drawn on the header
  public headerParams(node: Node): { input?: Param, output?: Param } {
    return this.headerByNode.get(node.id) ?? {}
  }

  // where a param's connector sits relative to its node
  public paramOffset(param: ParamRef): Point {
    return {
      x: param.type === 'output' ? NODE_WIDTH : 0,
      y: NODE_PADDING_TOP + (this.rowCache[param.id] + 1) * PARAM_ROW_HEIGHT + PARAM_ROW_HEIGHT / 2,
    }
  }

  public paramOffsetPosition(param: ParamRef): Point {
    const offset = this.paramOffset(param)
    return {
      x: this.parentNode(param).position.x + offset.x,
      y: this.parentNode(param).position.y + offset.y,
    }
  }

  public edgeSrcPos(edge: Edge): Point {
    return this.paramOffsetPosition(edge.src)
  }

  public edgeDstPos(edge: Edge): Point {
    return this.paramOffsetPosition(edge.dst)
  }
}
