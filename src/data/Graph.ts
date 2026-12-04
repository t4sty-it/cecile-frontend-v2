import { Edge, ParamRef } from "./Edge"
import { Node } from "./Node"
import { Param } from "./Param"
import { Point } from "./Point"
import { NODE_PADDING_TOP, NODE_WIDTH, PARAM_ROW_HEIGHT, nodeHeight } from "./layout"


export class Graph {
  constructor(
    public nodes: Node[],
    public params: Param[],
    public edges: Edge[]){
      this.nodeCache = Object.fromEntries(
        nodes.map(n => [n.id, n])
      )
      // params are rendered inputs first, then outputs, one per row; a node
      // with collapsed outputs shows them all on its first output row
      const rows = [
        ...params.filter(p => p.type !== 'output'),
        ...params.filter(p => p.type === 'output'),
      ]
      const rowCount: Record<string, number> = {}
      const firstOutputRow: Record<string, number> = {}
      for (const p of rows) {
        const row = rowCount[p.parentId] ?? 0
        if (p.type === 'output') firstOutputRow[p.parentId] ??= row
        this.rowCache[p.id] = p.type === 'output' && this.nodeCache[p.parentId]?.outputsCollapsed
          ? firstOutputRow[p.parentId]
          : row
        rowCount[p.parentId] = row + 1
        this.rowsByNode[p.parentId] = Math.max(this.rowsByNode[p.parentId] ?? 0, this.rowCache[p.id] + 1)
      }

      for (const p of params) {
        const byNode = p.type === 'output' ? this.outputsByNode : this.inputsByNode
        const list = byNode.get(p.parentId)
        if (list) list.push(p)
        else byNode.set(p.parentId, [p])
      }
    }

  private nodeCache: Record<string, Node> = {}
  private rowCache: Record<string, number> = {}
  // how many param rows each node shows (collapsed outputs share one)
  private rowsByNode: Record<string, number> = {}
  // each node's params, in order: looked up for every node on every render
  private inputsByNode = new Map<string, Param[]>()
  private outputsByNode = new Map<string, Param[]>()

  // the bottom-right corner of the area the nodes cover
  public extent(): Point {
    let x = 0, y = 0
    for (const n of this.nodes) {
      x = Math.max(x, n.position.x + NODE_WIDTH)
      y = Math.max(y, n.position.y + nodeHeight(this.rowsByNode[n.id] ?? 0))
    }
    return {x, y}
  }

  public parentNode(param: ParamRef) {
    return this.nodeCache[param.parentId]
  }

  // inputs and params
  public inputParams(node: Node): Param[] {
    return this.inputsByNode.get(node.id) ?? []
  }

  public outputParams(node: Node): Param[] {
    return this.outputsByNode.get(node.id) ?? []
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
