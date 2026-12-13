import { Node } from "@/data/Node";
import { Param } from "@/data/Param";
import { add, Point } from "@/data/Point";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { buildNode } from "@/lib/commands/node";
import { parse } from "@/lib/lang/parser";
import { registry } from "@/lib/modules/registry";
import { importsOf, isSatisfied, removeImport } from "@/lib/modules/imports";
import { ModuleErrorHandler } from "@/lib/modules/nodeTypes";
import { useLatest } from "./useLatest";
import { newId } from "@/lib/id";
import { arrangeGroup, descendantIds, groupNodes, PortBuilder, ungroupNode } from "@/lib/group";
import { useHistory } from "@/lib/history/useHistory";
import { emptyPatch, Patch, toSaved } from "@/lib/patch";
import { nodeTypesOf, runProgram } from "@/lib/patch/run";
import { Clip, copyNodes, pasteNodes } from "@/lib/clipboard";

// everything undo/redo restores, kept in one value so an action is one step
type Snapshot = Patch

export function useGraphData({ onModuleError }: { onModuleError: ModuleErrorHandler }) {

  // `push` changes the graph without recording it, `commit` records it as an
  // undo step: gestures (drags, placement) push on every move and commit at the end
  const [snapshot, push, commit, navigate, resetHistory] = useHistory(emptyPatch)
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

  // `screen`: the size of the screen the group will be opened on, see arrangeGroup
  const group = (ids: string[], parentId: string | undefined, screen: Point): string => {
    const groupId = newId()
    change(s => ({ ...s, ...arrangeGroup(groupNodes(s, ids, parentId, groupId, buildPort), groupId, screen) }))
    return groupId
  }

  // an undo step only if anything moved (history skips an unchanged snapshot),
  // so opening an already arranged group records nothing
  const arrange = (groupId: string, screen: Point) => {
    change(s => {
      const arranged = arrangeGroup(s, groupId, screen)
      return arranged === s ? s : { ...s, ...arranged }
    })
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

      const imported = specs.map(spec => ({ spec, module: loaded[pending.indexOf(spec)] }))
      // computed before changing anything: a program that throws changes nothing
      const next = runProgram(snapshotRef.current, cmd, { lines, imported, position, parentId, onModuleError })
      change(() => next)
      setError(null)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    }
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
  // starts over from the patch, with no undo history: the steps were the old
  // patch's. Like undo, the caller should drop references (selection, viewed
  // group) the patch lacks
  const load = (patch: Patch) => resetHistory(patch)

  return {
    nodes, params, edges, error, definitions, modules, nodeTypes,
    toggleConnection, moveNode, moveNodes,
    addNode, removeNodes, updateParam, toggleOutputs, relabelNode,
    copy: (ids: string[]) => copyNodes({ nodes, params, edges }, ids),
    paste,
    group, ungroup, arrange,
    execCommand, clearError, removeModule,
    commit, undo, redo, revert,
    serialize, load,
  }
}
