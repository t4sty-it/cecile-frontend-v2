import { Edge } from "@/data/Edge"
import { Node } from "@/data/Node"
import { Param } from "@/data/Param"
import { AudioNodeSpec } from "@/lib/audio_graph/AudioGraph"
import { Node as NodeType } from "@/lib/commands/node/node"
import { isGroup } from "@/lib/group"
import { notify } from "@/lib/modules/notices"
import { Imports, keyOf, registry } from "@/lib/modules/registry"
import { LatencyHint, readLatencyHint, writeLatencyHint } from "@/lib/settings"
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { useAudioGraph } from "./useAudioGraph"
import { useModuleBlame } from "./useModuleBlame"

type Patch = {
  nodes: Node[],
  params: Param[],
  edges: Edge[],
  modules: Imports,
  nodeTypes: Record<string, NodeType>,
}

// Keeps the Web Audio graph in step with the patch, from the first click on
// (see useAudioGraph): rebuilds what a module reload or a hang (see
// useModuleBlame) or a latency change invalidates, and reports what can't
// be built.
export function useAudioSync({ nodes, params, edges, modules, nodeTypes }: Patch) {
  // module node types appear as modules load: placeholders until then
  const registryVersion = useSyncExternalStore(registry.subscribe, () => registry.version)
  const [audioGraph, initialized] = useAudioGraph(name => nodeTypes[name]?.build)
  // bumped when the audio graph starts over, to rebuild it
  const [audioResets, setAudioResets] = useState(0)
  const { afterReconcile } = useModuleBlame(audioGraph, modules, () => setAudioResets(n => n + 1))

  const [latencyHint, setLatencyHintState] = useState(readLatencyHint)
  // before the first click makes the context
  useLayoutEffect(() => {
    audioGraph.current.setLatencyHint(latencyHint)
  })

  // Called from the click that picks it, so the context it restarts may play
  // straight away (autoplay policy).
  const setLatencyHint = (hint: LatencyHint) => {
    writeLatencyHint(hint)
    setLatencyHintState(hint)
    if (audioGraph.current.setLatencyHint(hint)) setAudioResets(n => n + 1)
  }

  // An alias now standing for other code (a local module imported again, an
  // undo across such an import): rebuild its nodes with that code. Before the
  // reconcile below, which then builds them.
  const lastModules = useRef(modules)
  useEffect(() => {
    const last = lastModules.current
    lastModules.current = modules
    const changed = new Set(Object.entries(modules)
      .filter(([alias, ref]) => last[alias] !== undefined && keyOf(last[alias]) != keyOf(ref))
      .map(([alias]) => alias))
    if (changed.size > 0)
      audioGraph.current.invalidate(nodes.filter(n => changed.has(n.name)).map(n => n.id))
  }, [audioGraph, modules, nodes])

  // what the audio graph needs of the nodes, kept the same while only their
  // positions change: dragging nodes around doesn't reconcile on every frame
  const audioNodesJson = JSON.stringify(nodes.filter(n => !isGroup(n)).map(({ id, name }) => ({ id, name })))
  const audioNodes = useMemo(() => JSON.parse(audioNodesJson) as AudioNodeSpec[], [audioNodesJson])

  useEffect(() => {
    if (!initialized) return
    // thrown out of an effect, an error would take the page and the patch with it
    try {
      audioGraph.current.reconcile({ nodes: audioNodes, params, edges })
    } catch (e) {
      console.error('audio graph reconcile failed', e)
      notify(`Audio engine error: ${e instanceof Error ? e.message : String(e)}`)
    }
    afterReconcile()
  }, [initialized, audioGraph, audioNodes, params, edges, registryVersion, audioResets, afterReconcile])

  return {
    latencyHint,
    setLatencyHint,
    // in seconds, once the context exists and if the browser reports it
    latency: () => audioGraph.current.latency,
  }
}
