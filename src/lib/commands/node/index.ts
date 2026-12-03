import { Node } from "@/data/Node";
import { Param } from "@/data/Param";
import { Point } from "@/data/Point";
import { newId } from "@/lib/id";

import { nodes } from "./nodes";
import { Node as NodeType } from "./node";


type NodeBuilder = (
  nodeType: string,
  args: {
  nodeOverrides: Partial<Node> & { name: string, position: Point}
  paramOverrides?: Record<string, string>
},
  // the node types to pick from: the built-ins, plus a patch's imported modules
  types?: Record<string, NodeType>,
) => [Node, Param[]]

export const buildNode: NodeBuilder = (
  nodeType,
  {
    nodeOverrides,
    paramOverrides = {}
  },
  types = nodes,
) => {
  const node = {
    id: nodeOverrides.id ?? newId(),
    name: nodeOverrides.name ?? nodeType,
    position: nodeOverrides.position,
    parentId: nodeOverrides.parentId,
  }

  const type = types[nodeType]
  if (type == null) throw new Error(`Unknown module type: ${nodeType}`)
  const params = buildParams(node, type, paramOverrides)

  return [node, params]
}

const buildParams: (node: Node, type: NodeType, overrides: Record<string, string>) => Param[]
= (node, type, overrides) => type.params().map(paramData => ({
  id: newId(),
  parentId: node.id,
  ...paramData,
  value: overrides[paramData.name] ?? paramData.value
}))

export const commands = Object.keys(nodes)