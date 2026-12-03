import { Node } from "@/data/Node";
import { Param } from "@/data/Param";
import { Point } from "@/data/Point";
import { buildNode } from "@/lib/commands/node";
import { meta } from "@/lib/commands/meta/meta";
import { Node as NodeType } from "@/lib/commands/node/node";
import { nodes as builtinNodes } from '@/lib/commands/node/nodes'
import { graphOf, union, valuesOf } from "@/lib/graph";
import { GraphData, GROUP_NODE_NAME, viewOf } from "@/lib/group";
import { edgeKey, newId } from "@/lib/id";
import { execProgram } from "@/lib/lang";
import { applyImports, checkDefinitions, definedNamesOf, orphanNames } from "@/lib/modules/imports";
import { ModuleErrorHandler, moduleNodeTypes } from "@/lib/modules/nodeTypes";
import { Imports } from "@/lib/modules/registry";
import { Patch } from ".";

// the built-in node types plus the worklet modules the patch imports
export const nodeTypesOf = (imports: Imports, onModuleError: ModuleErrorHandler): Record<string, NodeType> =>
  ({ ...builtinNodes, ...moduleNodeTypes(imports, onModuleError) })

const langGraphOf = (graph: GraphData) => graphOf<Node, Param>(
  graph.nodes,
  graph.params,
  graph.edges.map(e => ({ id: edgeKey(e.src.id, e.dst.id), src: e.src.id, dst: e.dst.id }))
)

export type RunOptions = {
  // the program's parsed lines, as execProgram parses `cmd`
  lines: unknown[],
  // its #imports, with the modules they loaded (see applyImports)
  imported: Parameters<typeof applyImports>[1],
  // where new nodes go, and in which group
  position: Point,
  parentId: string | undefined,
  onModuleError: ModuleErrorHandler,
}

// Runs a console program against a patch, returning the patch after it: the
// imports applied, then the program's diff unioned in. Throws (a
// CommandError, mostly) without side effects when it can't run.
export function runProgram(
  patch: Patch,
  cmd: string,
  { lines, imported, position, parentId, onModuleError }: RunOptions,
): Patch {
  const { nodes, params, edges, definitions, modules } = patch
  const builtins = Object.keys(builtinNodes)
  const state = applyImports(
    { imports: modules, definitions }, imported, builtins, orphanNames(nodes, modules, builtins))
  checkDefinitions(definedNamesOf(lines), state.imports)

  const types = nodeTypesOf(state.imports, onModuleError)
  const nodeBuilders = Object.fromEntries(
    Object.keys(types)
      .map(name => [
        name,
        () => buildNode(name, { nodeOverrides: { name, position, parentId } }, types),
      ])
  )

  const srcGraph = langGraphOf({ nodes, params, edges })
  // selectors only see the current level; the diff never contains selected
  // nodes, so the pins they expose don't leak into the graph
  const levelGraph = langGraphOf(viewOf(nodes, params, edges, parentId))

  const buildGroup = (): Node => ({
    id: newId(),
    name: GROUP_NODE_NAME,
    group: true,
    position,
    parentId,
  })

  const { diff, definitions: newDefinitions } = execProgram(
    cmd, levelGraph, nodeBuilders, position,
    // imports were handled before running
    { ...meta, import: () => {} },
    { definitions: state.definitions, buildGroup },
  )
  const [newNodes, newParams, newEdges] = valuesOf(union(srcGraph, diff))
  const paramById = new Map(newParams.map(p => [p.id, p]))
  return {
    nodes: newNodes,
    params: newParams,
    edges: newEdges.flatMap(e => {
      const src = paramById.get(e.src)
      const dst = paramById.get(e.dst)
      return src && dst ? [{ src, dst }] : []
    }),
    definitions: newDefinitions,
    modules: state.imports,
  }
}
