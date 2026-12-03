import { Node } from "@/data/Node";
import { Param } from "@/data/Param";
import { add, Point } from "@/data/Point";
import { graphOf, union, valuesOf } from "@/lib/graph";
import { execProgram } from "@/lib/lang";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { nodes as builtinNodes } from '@/lib/commands/node/nodes'
import { buildNode } from "@/lib/commands/node";
import { Node as NodeType } from "@/lib/commands/node/node";
import { meta } from "@/lib/commands/meta/meta";
import { parse } from "@/lib/lang/parser";
import { Imports, registry } from "@/lib/modules/registry";
import { applyImports, checkDefinitions, definedNamesOf, importsOf, isSatisfied, orphanNames, removeImport } from "@/lib/modules/imports";
import { ModuleErrorHandler, moduleNodeTypes } from "@/lib/modules/nodeTypes";
import { useLatest } from "./useLatest";
import { edgeKey, newId } from "@/lib/id";
import { descendantIds, GraphData, GROUP_NODE_NAME, groupNodes, PortBuilder, ungroupNode, viewOf } from "@/lib/group";
import { useHistory } from "@/lib/history/useHistory";
import { emptyPatch, Patch, toSaved } from "@/lib/patch";
import { Clip, copyNodes, pasteNodes } from "@/lib/clipboard";


// everything undo/redo restores, kept in one value so an action is one step
type Snapshot = Patch

// the built-in node types plus the worklet modules the patch imports
const nodeTypesOf = (imports: Imports, onModuleError: ModuleErrorHandler): Record<string, NodeType> =>
  ({ ...builtinNodes, ...moduleNodeTypes(imports, onModuleError) })

export function useGraphData({ onModuleError }: { onModuleError: ModuleErrorHandler }) {

  // `push` changes the graph without recording it, `commit` records it as an
  // undo step: gestures (drags, placement) push on every move and commit at the end
  const [snapshot, push, commit, navigate] = useHistory(emptyPatch)
  // definitions are group templates defined from the console, global to the patch
  const { nodes, params, edges, definitions, modules } = snapshot
  // execCommand reads it after awaiting the imports, which may take a while
  const snapshotRef = useLatest(snapshot)
  const [error, setError] = useState<string | null>(null)
  // node types change as modules load or get blocked
  const registryVersion = useSyncExternalStore(registry.subscribe, () => registry.version)
  const nodeTypes = useMemo(
    () => nodeTypesOf(modules, onModuleError),
    // registryVersion: what moduleNodeTypes reads from the registry changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [modules, onModuleError, registryVersion])

  const change = (f: (s: Snapshot) => Snapshot) => {
    push(f)
    commit()
  }

  useEffect(() => {
    if (error === null) return
    const timeout = setTimeout(() => setError(null), 5000)
    return () => clearTimeout(timeout)
  }, [error])

  // the canvas may hand over group pins, i.e. port params re-parented to the group
  // looked up in the snapshot being changed, not the rendered one, which may
  // already be behind (e.g. a draft pushed since)
  const toggleConnection = (srcPin: Param, dstPin: Param) => {
    change(s => {
      const src = s.params.find(p => p.id == srcPin.id)
      const dst = s.params.find(p => p.id == dstPin.id)
      if (src == null || dst == null) return s

      const edgeIdx = s.edges.findIndex(e => e.src.id == src.id && e.dst.id == dst.id)
      return {
        ...s,
        edges: edgeIdx >= 0
          ? s.edges.toSpliced(edgeIdx, 1)
          : [...s.edges, {src, dst}]
      }
    })
  }

  // moves are drafts: the caller commits when the gesture ends
  const moveNode = (id: string, point: Point) => {
    push(s => ({
      ...s,
      nodes: s.nodes.map(node =>
        node.id === id
          ? {...node, position: point}
          : node)
    }))
  }

  const moveNodes = (ids: string[], delta: Point) => {
    push(s => ({
      ...s,
      nodes: s.nodes.map(node =>
        ids.includes(node.id)
          ? {...node, position: add(node.position, delta)}
          : node
      )
    }))
  }

  const buildPort: PortBuilder = (type, position, parentId) =>
    buildNode(type, { nodeOverrides: { name: type, position, parentId } })

  const group = (ids: string[], parentId: string | undefined): string => {
    const groupId = newId()
    change(s => ({ ...s, ...groupNodes(s, ids, parentId, groupId, buildPort) }))
    return groupId
  }

  const ungroup = (groupIds: string[]) => {
    change(s => ({ ...s, ...groupIds.reduce(ungroupNode, s) }))
  }

  // `draft` leaves the step open, e.g. while the new node is being placed
  const addNode = (node: Node, params: Param[], { draft = false } = {}) => {
    const f = (s: Snapshot) => ({
      ...s,
      nodes: [...s.nodes, node],
      params: [...s.params, ...params],
    })
    if (draft) push(f)
    else change(f)
  }

  // pastes a clip, returning the ids of the pasted roots, e.g. to select them
  const paste = (clip: Clip, position: Point, parentId: string | undefined): string[] => {
    const pasted = pasteNodes(clip, position, parentId, newId)
    change(s => ({
      ...s,
      nodes: [...s.nodes, ...pasted.nodes],
      params: [...s.params, ...pasted.params],
      edges: [...s.edges, ...pasted.edges],
    }))
    return pasted.nodes.filter(n => n.parentId === parentId).map(n => n.id)
  }

  const removeNodes = (ids: string[]) => {
    change(s => {
      const removed = new Set(descendantIds(s.nodes, ids))
      return {
        ...s,
        nodes: s.nodes.filter(node => !removed.has(node.id)),
        params: s.params.filter(param => !removed.has(param.parentId)),
        edges: s.edges.filter(edge =>
          !removed.has(edge.src.parentId) && !removed.has(edge.dst.parentId)),
      }
    })
  }

  const toggleOutputs = (id: string) => {
    change(s => ({
      ...s,
      nodes: s.nodes.map(node => node.id === id
        ? { ...node, outputsCollapsed: !node.outputsCollapsed }
        : node)
    }))
  }

  // an undefined label removes it
  const relabelNode = (id: string, label: string | undefined) => {
    change(s => ({
      ...s,
      nodes: s.nodes.map(node => {
        if (node.id !== id) return node
        const { label: _, ...rest } = node
        return label === undefined ? rest : { ...rest, label }
      })
    }))
  }

  // `written`: a number as typed (`C4`, `40ms`), which its field keeps showing
  const updateParam = (id: string, value: string | number | File, written?: string) => {
    change(s => ({
      ...s,
      params: s.params.map(param => {
        if (param.id != id) return param
        const { written: _, ...rest } = param
        return written === undefined ? { ...rest, value } : { ...rest, value, written }
      })
    }))
  }

  // `position` is where new nodes go, i.e. the mouse when the command was
  // submitted. Async because of `#import`: imports are hoisted, their modules
  // are fetched before the program runs.
  const execCommand = async (cmd: string, position: Point, parentId?: string): Promise<boolean> => {
    try {
      const lines = parse(cmd) as unknown[]
      const specs = importsOf(lines)
      const pending = specs.filter(spec => !isSatisfied(spec, snapshotRef.current.modules))
      const loaded = await Promise.all(pending.map(spec => registry.load(spec.package, spec.version)))

      run(cmd, lines, specs.map(spec => ({ spec, module: loaded[pending.indexOf(spec)] })), position, parentId)
      setError(null)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
  }

  const run = (
    cmd: string,
    lines: unknown[],
    imported: Parameters<typeof applyImports>[1],
    position: Point,
    parentId: string | undefined,
  ) => {
    const { nodes, params, edges, definitions, modules } = snapshotRef.current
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

    const langGraphOf = (graph: GraphData) => graphOf<Node, Param>(
      graph.nodes,
      graph.params,
      graph.edges.map(e => ({id: edgeKey(e.src.id, e.dst.id), src: e.src.id, dst: e.dst.id }))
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
    change(() => ({
      nodes: newNodes,
      params: newParams,
      edges: newEdges.flatMap(e => {
        const src = paramById.get(e.src)
        const dst = paramById.get(e.dst)
        return src && dst ? [{ src, dst }] : []
      }),
      definitions: newDefinitions,
      modules: state.imports,
    }))
  }

  // one undo step; the module's nodes become placeholders, see removeImport
  const removeModule = (alias: string) => {
    change(s => {
      const { imports, definitions } = removeImport({ imports: s.modules, definitions: s.definitions }, alias)
      return { ...s, modules: imports, definitions }
    })
  }

  const clearError = () => setError(null)

  // undo/redo return the restored snapshot, so callers can prune stale references
  const undo = () => navigate(-1)
  const redo = () => navigate(1)
  // drops uncommitted drafts, e.g. a cancelled placement
  const revert = () => navigate(0)

  const serialize = () => toSaved(snapshot)
  // one undo step, so loading over unsaved work can be undone; like undo, the
  // caller should drop references (selection, viewed group) the patch lacks
  const load = (patch: Patch) => change(() => patch)

  return {
    nodes, params, edges, error, definitions, modules, nodeTypes,
    toggleConnection, moveNode, moveNodes,
    addNode, removeNodes, updateParam, toggleOutputs, relabelNode,
    copy: (ids: string[]) => copyNodes({ nodes, params, edges }, ids),
    paste,
    group, ungroup,
    execCommand, clearError, removeModule,
    commit, undo, redo, revert,
    serialize, load,
  }
}
