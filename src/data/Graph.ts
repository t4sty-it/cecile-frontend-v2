import { Edge } from "./Edge"
import { Node } from "./Node"
import { Param } from "./Param"
import { Point } from "./Point"

// must match the node layout in AppNode/AppParam styles (the header and
// every param row are pinned to PARAM_ROW_HEIGHT there)
const NODE_WIDTH = 220
const NODE_PADDING_TOP = 8
const PARAM_ROW_HEIGHT = 25

export class Graph {
  constructor(
    public nodes: Node[],
    public params: Param[],
    public edges: Edge[]){
      this.nodeCache = Object.fromEntries(
        nodes.map(n => [n.id, n])
      )
      // params are rendered inputs first, then outputs, one per row
      const rows = [
        ...params.filter(p => p.type !== 'output'),
        ...params.filter(p => p.type === 'output'),
      ]
      const rowCount: Record<string, number> = {}
      for (const p of rows) {
        this.rowCache[p.id] = rowCount[p.parentId] ?? 0
        rowCount[p.parentId] = this.rowCache[p.id] + 1
      }
    }

  private nodeCache: Record<string, Node> = {}
  private rowCache: Record<string, number> = {}

  public parentNode(param: Param) {
    return this.nodeCache[param.parentId]
  }

  public inputParams(node: Node): Param[] {
    return this.params.filter(p =>
      this.parentNode(p).id === node.id &&
      (p.type === 'input' || p.type === 'param')
    ) ?? []
  }

  public outputParams(node: Node): Param[] {
    return this.params.filter(p =>
      this.parentNode(p).id === node.id &&
      p.type === 'output'
    ) ?? []
  }

  // where a param's connector sits relative to its node
  public paramOffset(param: Param): Point {
    return {
      x: param.type === 'output' ? NODE_WIDTH : 0,
      y: NODE_PADDING_TOP + (this.rowCache[param.id] + 1) * PARAM_ROW_HEIGHT + PARAM_ROW_HEIGHT / 2,
    }
  }

  public paramOffsetPosition(param: Param): Point {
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
