import AppGraph from "@/components/AppGraph/AppGraph";
import ConsoleInput, { ConsoleInputHandle } from "@/components/ConsoleInput/ConsoleInput";
import { DocsOutletContext } from "@/components/DocsOverlay/DocsOverlay";
import HelpButton from "@/components/HelpButton/HelpButton";
import { Node } from "@/data/Node";
import { useGraphData } from "@/hooks/useGraphData";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useMidiLearn } from "@/hooks/useMidiLearn";
import { useMousePositionRef } from "@/hooks/useMousePosition";
import { buildNode } from "@/lib/commands/node";
import { MidiLearnResult } from "@/lib/midi/learn";
import { fuzzyFind } from "@/utils/fuzzyFind";
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ancestry, isGroup, viewOf } from "@/lib/group";
import { useSelectionStore } from "@/contexts/SelectionContext";
import { Outlet, useNavigate } from "react-router-dom";
import { useAudioGraph } from "@/hooks/useAudioGraph";
import { AudioNodeSpec } from "@/lib/audio_graph/AudioGraph";
import CommandPalette from "@/components/CommandPalette/CommandPalette";
import { usePlacement } from "@/hooks/usePlacement";
import AppMenu from "@/components/AppMenu/AppMenu";
import { LibrariesIcon, LoadIcon, MidiIcon, PaletteIcon, SaveIcon } from "@/components/icons";
import MidiLearnModal from "@/components/MidiLearnModal/MidiLearnModal";
import SavePatchDialog from "@/components/PatchDialog/SavePatchDialog";
import LoadPatchDialog from "@/components/PatchDialog/LoadPatchDialog";
import { Patch } from "@/lib/patch";
import { Clip } from "@/lib/clipboard";
import { keyOf, loadImports, registry } from "@/lib/modules/registry";
import { reportModuleError } from "@/lib/modules/blame";
import { notify } from "@/lib/modules/notices";
import { useModuleBlame } from "@/hooks/useModuleBlame";
import Notices from "@/components/Notices/Notices";
import ErrorBoundary from "@/components/ErrorBoundary/ErrorBoundary";

import './graph-page.scss'

export default function GraphPage() {

  const graph = useGraphData({ onModuleError: reportModuleError })
  // module node types appear as modules load: placeholders until then
  const registryVersion = useSyncExternalStore(registry.subscribe, () => registry.version)
  const [audioGraph, initialized] = useAudioGraph(name => graph.nodeTypes[name]?.build)
  // bumped when the audio graph starts over, to rebuild it
  const [audioResets, setAudioResets] = useState(0)
  const { afterReconcile } = useModuleBlame(audioGraph, graph.modules, () => setAudioResets(n => n + 1))
  const inputRef = useRef<ConsoleInputHandle>(null)

  const mousePositionRef = useMousePositionRef()
  const midiLearn = useMidiLearn()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [patchDialog, setPatchDialog] = useState<'save' | 'load' | null>(null)
  const [patchName, setPatchName] = useState('')
  const placement = usePlacement(graph.moveNode, graph.commit, graph.revert)
  const routerNavigate = useNavigate()
  const openLibraries = () => routerNavigate('/graph/libraries')

  const selection = useSelectionStore()
  const [currentParentId, setCurrentParentId] = useState<string | undefined>()
  // kept the same between renders that don't change it, so the canvas can skip work
  const view = useMemo(
    () => viewOf(graph.nodes, graph.params, graph.edges, currentParentId),
    [graph.nodes, graph.params, graph.edges, currentParentId])
  const path = ancestry(graph.nodes, currentParentId)

  const navigate = (parentId: string | undefined) => {
    selection.clear()
    setCurrentParentId(parentId)
  }

  const groupSelection = () => {
    const ids = selection.nodes.filter(id => view.nodes.some(n => n.id == id))
    if (ids.length == 0) return
    selection.set([graph.group(ids, currentParentId)])
  }

  const ungroupSelection = () => {
    const groups = view.nodes.filter(n => isGroup(n) && selection.nodes.includes(n.id))
    graph.ungroup(groups.map(n => n.id))
    selection.clear()
  }

  const selectAll = () => {
    selection.set(view.nodes.map(n => n.id))
  }

  const deselectAll = () => {
    selection.set([])
  }

  // in memory rather than the system clipboard, so file params (samples) survive
  const clipboard = useRef<Clip | null>(null)

  const copySelected = () => {
    const clip = graph.copy(selection.nodes.filter(id => view.nodes.some(n => n.id == id)))
    if (clip != null) clipboard.current = clip
  }

  const paste = () => {
    if (clipboard.current == null) return
    selection.set(graph.paste(clipboard.current, mousePositionRef.current, currentParentId))
  }

  const deleteSelected = () => {
    graph.removeNodes(selection.nodes)
    selection.set([])
  }

  // the restored graph may lack the selected nodes or the group being viewed
  const restore = (nodes: Node[]) => {
    const ids = new Set(nodes.map(n => n.id))
    if (currentParentId !== undefined && !ids.has(currentParentId)) navigate(undefined)
    else selection.set(selection.nodes.filter(id => ids.has(id)))
  }

  const undo = () => restore(graph.undo().nodes)
  const redo = () => restore(graph.redo().nodes)

  // the selection and viewed group belong to the old patch. The patch's
  // modules are fetched first; the ones that fail become placeholders
  const loadPatch = async (patch: Patch, name: string) => {
    const failures = await loadImports(patch.modules)
    failures.forEach(message => notify(message))
    graph.load(patch)
    navigate(undefined)
    setPatchName(name)
  }

  const onPaletteSelect =(nodeType: string) => {
    const [node, params] = buildNode(nodeType, {
      nodeOverrides: { name: nodeType, position: mousePositionRef.current, parentId: currentParentId }
    }, graph.nodeTypes)
    // one undo step from creation to drop; cancelling the placement reverts it
    graph.addNode(node, params, { draft: true })
    setPaletteOpen(false)
    placement.start(node.id)
  }

  const onMidiLearned = ({ nodeType, paramOverrides }: MidiLearnResult) => {
    const [node, params] = buildNode(nodeType, {
      nodeOverrides: { name: nodeType, position: mousePositionRef.current, parentId: currentParentId },
      paramOverrides
    }, graph.nodeTypes)
    graph.addNode(node, params)
  }

  useKeyboardShortcuts([
    [['Space'], _ => inputRef.current?.focus()],
    [['m'], () => midiLearn.start(onMidiLearned)],
    [['p'], () => setPaletteOpen(true)],
    [['s'], () => setPatchDialog('save')],
    [['o'], () => setPatchDialog('load')],
    [['l'], openLibraries],
    [['g'], groupSelection],
    [['Shift', 'g'], ungroupSelection],
    [['a'], selectAll],
    [['Shift', 'a'], deselectAll],
    [['Backspace'], deleteSelected],
    [['Delete'], deleteSelected],
    [['Control', 'c'], copySelected],
    [['Meta', 'c'], copySelected],
    [['Control', 'v'], paste],
    [['Meta', 'v'], paste],
    [['Control', 'z'], undo],
    [['Meta', 'z'], undo],
    [['Control', 'Shift', 'z'], redo],
    [['Meta', 'Shift', 'z'], redo],
    [['Control', 'y'], redo],
  ])

  // An alias now standing for other code (a local module imported again, an
  // undo across such an import): rebuild its nodes with that code. Before the
  // reconcile below, which then builds them.
  const lastModules = useRef(graph.modules)
  useEffect(() => {
    const last = lastModules.current
    lastModules.current = graph.modules
    const changed = new Set(Object.entries(graph.modules)
      .filter(([alias, ref]) => last[alias] !== undefined && keyOf(last[alias]) != keyOf(ref))
      .map(([alias]) => alias))
    if (changed.size > 0)
      audioGraph.current.invalidate(graph.nodes.filter(n => changed.has(n.name)).map(n => n.id))
  }, [audioGraph, graph.modules, graph.nodes])

  // what the audio graph needs of the nodes, kept the same while only their
  // positions change: dragging nodes around doesn't reconcile on every frame
  const audioNodesJson = JSON.stringify(graph.nodes.filter(n => !isGroup(n)).map(({ id, name }) => ({ id, name })))
  const audioNodes = useMemo(() => JSON.parse(audioNodesJson) as AudioNodeSpec[], [audioNodesJson])

  useEffect(() => {
    if (!initialized) return
    // thrown out of an effect, an error would take the page and the patch with it
    try {
      audioGraph.current.reconcile({ nodes: audioNodes, params: graph.params, edges: graph.edges })
    } catch (e) {
      console.error('audio graph reconcile failed', e)
      notify(`Audio engine error: ${e instanceof Error ? e.message : String(e)}`)
    }
    afterReconcile()
  }, [initialized, audioGraph, audioNodes, graph.params, graph.edges, registryVersion, audioResets, afterReconcile])

  const docsContext: DocsOutletContext = {
    loadCommand: cmd => inputRef.current?.load(cmd),
    imports: graph.modules,
    removeModule: graph.removeModule,
    instancesOf: alias => graph.nodes.filter(n => n.name == alias).length,
  }

  const onCommand = (cmd: string) => {
    return graph.execCommand(cmd, mousePositionRef.current, currentParentId)
  }
  
  const [hints, setHints] = useState<string[]>([])
  const onInput = (input: string) => {
    if (input.length > 0) {
      graph.clearError()

      const tokens = input.split(/\W/)
      const tail = tokens.at(-1) ?? ''
      const head = input.length > tail.length
        ? input.slice(0, input.length - tail.length)
        : ''
      const availableCommands = () => [...Object.keys(graph.definitions), ...Object.keys(graph.nodeTypes)]
      if (tail.length > 0)
        setHints(fuzzyFind(tail, availableCommands()).map(r => head + r))
      else setHints([])
    }
    else setHints([])
  }

  return (
    <div className="page graph-page">

      <ErrorBoundary what="The canvas">
        <AppGraph
          nodes={view.nodes}
          params={view.params}
          edges={view.edges}
          onMoveNodes={graph.moveNodes}
          onMoveNodesEnd={graph.commit}
          onDeleteNode={id => graph.removeNodes([id])}
          onToggleConnection={graph.toggleConnection}
          onUpdateParam={graph.updateParam}
          onToggleOutputs={graph.toggleOutputs}
          onRelabelNode={graph.relabelNode}
          onEnterGroup={navigate}
          nodeProblem={node => {
            const ref = graph.modules[node.name]
            if (ref?.kind == 'worklet') return registry.problem(ref)
            // left behind by a module removed from the patch
            if (ref === undefined && !isGroup(node) && graph.nodeTypes[node.name] == null) return 'module removed'
            return undefined
          }}
        />
      </ErrorBoundary>

      <div className="graph-page__header">
        Cécile 2.0
      </div>

      {path.length > 0 &&
        <nav className="graph-page__breadcrumb">
          <button onClick={() => navigate(undefined)}>root</button>
          {path.map((n, idx) =>
            <Fragment key={n.id}>
              <span>/</span>
              <button
                onClick={() => navigate(n.id)}
                disabled={idx == path.length - 1}
              >
                {n.label ?? n.name}
              </button>
            </Fragment>
          )}
        </nav>
      }

      <HelpButton/>

      <AppMenu items={[
        { label: 'Command palette', icon: <PaletteIcon size={20} />, shortcut: 'P', onSelect: () => setPaletteOpen(true) },
        { label: 'Save patch', icon: <SaveIcon size={20} />, shortcut: 'S', onSelect: () => setPatchDialog('save') },
        { label: 'Load patch', icon: <LoadIcon size={20} />, shortcut: 'O', onSelect: () => setPatchDialog('load') },
        { label: 'MIDI learn', icon: <MidiIcon size={20} />, shortcut: 'M', onSelect: () => midiLearn.start(onMidiLearned) },
        { label: 'Libraries', icon: <LibrariesIcon size={20} />, shortcut: 'L', onSelect: openLibraries },
      ]}/>

      {midiLearn.learning && <MidiLearnModal cancel={midiLearn.cancel}/>}

      <ConsoleInput
        ref={inputRef}
        onCommand={onCommand}
        onInput={onInput}
        hints={hints}
        error={graph.error}
      />

      {paletteOpen &&
        <CommandPalette types={graph.nodeTypes} onSelect={onPaletteSelect} onClose={() => setPaletteOpen(false)}/>
      }

      {patchDialog == 'save' &&
        <SavePatchDialog
          name={patchName}
          serialize={graph.serialize}
          onSaved={setPatchName}
          onClose={() => setPatchDialog(null)}
        />
      }

      {patchDialog == 'load' &&
        <LoadPatchDialog onLoad={loadPatch} onClose={() => setPatchDialog(null)}/>
      }

      <Notices/>

      <Outlet context={docsContext}/>
    </div>
  )
}