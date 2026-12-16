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
import { hintsFor } from "@/lib/lang/hints";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ancestry, isGroup, viewOf } from "@/lib/group";
import { useSelectionStore } from "@/contexts/SelectionContext";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAudioSync } from "@/hooks/useAudioSync";
import CommandPalette from "@/components/CommandPalette/CommandPalette";
import { usePlacement } from "@/hooks/usePlacement";
import AppMenu from "@/components/AppMenu/AppMenu";
import { LibrariesIcon, LoadIcon, MidiIcon, NewIcon, PaletteIcon, SaveIcon, SettingsIcon, ShowcaseIcon } from "@/components/icons";
import SettingsDialog from "@/components/SettingsDialog/SettingsDialog";
import MidiLearnModal from "@/components/MidiLearnModal/MidiLearnModal";
import SavePatchDialog from "@/components/PatchDialog/SavePatchDialog";
import LoadPatchDialog from "@/components/PatchDialog/LoadPatchDialog";
import OpenSharedDialog from "@/components/PatchDialog/OpenSharedDialog";
import NewPatchDialog from "@/components/PatchDialog/NewPatchDialog";
import { formatSharedRef, parseSharedRef, repositoryUrl, SharedRef } from "@/lib/showcase/ref";
import { emptyPatch, Patch } from "@/lib/patch";
import { formatLocalRef, parseLocalRef } from "@/lib/patch/ref";
import { loadPatch as loadStoredPatch } from "@/lib/patch/storage";
import { Clip } from "@/lib/clipboard";
import { loadImports, registry } from "@/lib/modules/registry";
import { reportModuleError } from "@/lib/modules/blame";
import { notify } from "@/lib/modules/notices";
import Notices from "@/components/Notices/Notices";
import ErrorBoundary from "@/components/ErrorBoundary/ErrorBoundary";
import { canvasPoint } from "@/utils/canvasPoint";
import { Point } from "@/data/Point";

import './graph-page.scss'

export default function GraphPage() {

  const graph = useGraphData({ onModuleError: reportModuleError })
  const audio = useAudioSync(graph)
  const inputRef = useRef<ConsoleInputHandle>(null)

  const mousePositionRef = useMousePositionRef()
  // the canvas scrolls: where the mouse is on it, not on screen, is where nodes go
  const canvasRef = useRef<HTMLDivElement>(null)
  const mouseOnCanvas = () => canvasPoint(canvasRef.current, mousePositionRef.current)
  const midiLearn = useMidiLearn()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [dialog, setDialog] = useState<'new' | 'save' | 'load' | 'settings' | null>(null)
  const [patchName, setPatchName] = useState('')
  const placement = usePlacement(
    (id: string, client: Point) => graph.moveNode(id, canvasPoint(canvasRef.current, client)),
    graph.commit, graph.revert)
  const routerNavigate = useNavigate()
  const openLibraries = () => routerNavigate('/graph/libraries')
  const openShowcase = () => routerNavigate('/graph/showcase')

  const selection = useSelectionStore()
  const [currentParentId, setCurrentParentId] = useState<string | undefined>()
  // kept the same between renders that don't change it, so the canvas can skip work
  const view = useMemo(
    () => viewOf(graph.nodes, graph.params, graph.edges, currentParentId),
    [graph.nodes, graph.params, graph.edges, currentParentId])
  const path = ancestry(graph.nodes, currentParentId)

  // the visible part of the canvas, which groups are arranged to fit, see arrangeGroup
  const screenSize = (): Point => {
    const screen = canvasRef.current?.parentElement
    return { x: screen?.clientWidth ?? window.innerWidth, y: screen?.clientHeight ?? window.innerHeight }
  }

  // a group opens scrolled to the top-left, its children arranged on screen
  const navigate = (parentId: string | undefined) => {
    selection.clear()
    if (parentId !== undefined) graph.arrange(parentId, screenSize())
    canvasRef.current?.parentElement?.scrollTo(0, 0)
    setCurrentParentId(parentId)
  }

  const groupSelection = () => {
    const ids = selection.nodes.filter(id => view.nodes.some(n => n.id == id))
    if (ids.length == 0) return
    selection.set([graph.group(ids, currentParentId, screenSize())])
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
    selection.set(graph.paste(clipboard.current, mouseOnCanvas(), currentParentId))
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

  // The url hash names where the loaded patch comes from: a shared patch (see
  // lib/showcase/ref), so the url can be passed around, or one saved in this
  // browser (lib/patch/ref), so a reload reopens it. A shared one that isn't
  // the loaded one asks before loading; coming from a link, the showcase or a
  // publish, it's handled the same way. A saved one is the user's own and
  // loads straight away.
  const { hash } = useLocation()
  const [loadedHash, setLoadedHash] = useState<string | null>(null)
  const hashRef = parseSharedRef(hash)
  const pendingShare = hashRef && formatSharedRef(hashRef) !== loadedHash ? hashRef : null
  const hashLocal = parseLocalRef(hash)
  const pendingLocal = hashLocal !== undefined && formatLocalRef(hashLocal) !== loadedHash ? hashLocal : undefined
  // where the loaded patch comes from, in the header
  const loadedRef = loadedHash === null ? undefined : parseSharedRef(loadedHash)
  const loadedLocal = loadedHash === null ? undefined : parseLocalRef(loadedHash)

  const showHash = (key: string | null) => {
    setLoadedHash(key)
    if (key !== null || hash !== '') routerNavigate(key === null ? '/graph' : `/graph#${key}`, { replace: true })
  }

  const loadShared = async (patch: Patch, name: string) => {
    if (pendingShare === null) return
    await loadPatch(patch, name)
    setLoadedHash(formatSharedRef(pendingShare))
  }

  // declining leaves the url naming the patch still loaded
  const declineShared = () => showHash(loadedHash)

  // an imported file has no name to put in the hash
  const loadLocalPatch = async (patch: Patch, name: string, stored: boolean) => {
    await loadPatch(patch, name)
    showHash(stored ? formatLocalRef(name) : null)
  }

  // the key being opened, so the effect running twice (strict mode, or a
  // render before the load ends) doesn't load it twice
  const openingLocal = useRef<string | null>(null)
  const openLocal = async (name: string) => {
    try {
      await loadLocalPatch(loadStoredPatch(name), name, true)
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e))
      // the url goes back to naming the patch still loaded
      showHash(loadedHash)
    } finally {
      openingLocal.current = null
    }
  }
  useEffect(() => {
    if (pendingLocal === undefined) return
    const key = formatLocalRef(pendingLocal)
    if (openingLocal.current === key) return
    openingLocal.current = key
    void openLocal(pendingLocal)
    // runs for the patch the hash names; the functions are new every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLocal])

  // the hash no longer names a patch that exists
  const onDeletedLocal = (name: string) => {
    if (name === loadedLocal) showHash(null)
  }

  const onSaved = (name: string) => {
    setPatchName(name)
    showHash(formatLocalRef(name))
  }

  const onPublished = (ref: SharedRef) => {
    showHash(formatSharedRef(ref))
    setPatchName(ref.repo)
  }

  const isEmpty = graph.nodes.length == 0
    && Object.keys(graph.modules).length == 0
    && Object.keys(graph.definitions).length == 0
  // starts over as on opening the editor: no undo history to go back to
  const startNew = () => {
    graph.load(emptyPatch)
    navigate(undefined)
    setPatchName('')
    showHash(null)
  }
  const newPatch = () => {
    if (isEmpty) startNew()
    else setDialog('new')
  }

  const onPaletteSelect =(nodeType: string) => {
    const [node, params] = buildNode(nodeType, {
      nodeOverrides: { name: nodeType, position: mouseOnCanvas(), parentId: currentParentId }
    }, graph.nodeTypes)
    // one undo step from creation to drop; cancelling the placement reverts it
    graph.addNode(node, params, { draft: true })
    setPaletteOpen(false)
    placement.start(node.id)
  }

  const onMidiLearned = ({ nodeType, paramOverrides }: MidiLearnResult) => {
    const [node, params] = buildNode(nodeType, {
      nodeOverrides: { name: nodeType, position: mouseOnCanvas(), parentId: currentParentId },
      paramOverrides
    }, graph.nodeTypes)
    graph.addNode(node, params)
  }

  useKeyboardShortcuts([
    [['Space'], _ => inputRef.current?.focus()],
    [['m'], () => midiLearn.start(onMidiLearned)],
    [['p'], () => setPaletteOpen(true)],
    [['n'], newPatch],
    [['s'], () => setDialog('save')],
    [['o'], () => setDialog('load')],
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

  const docsContext: DocsOutletContext = {
    loadCommand: cmd => inputRef.current?.load(cmd),
    imports: graph.modules,
    removeModule: graph.removeModule,
    instancesOf: alias => graph.nodes.filter(n => n.name == alias).length,
  }

  const onCommand = (cmd: string) => {
    return graph.execCommand(cmd, mouseOnCanvas(), currentParentId)
  }
  
  const [hints, setHints] = useState<string[]>([])
  const onInput = (input: string) => {
    if (input.length > 0) graph.clearError()
    setHints(hintsFor(input, {
      names: [...Object.keys(graph.definitions), ...Object.keys(graph.nodeTypes)],
      paramsOf: name => Object.hasOwn(graph.definitions, name)
        ? graph.definitions[name].args.map(arg => ({ name: arg, type: 'param', dataType: 'number' }))
        : graph.nodeTypes[name]?.params(),
      nodes: view.nodes,
    }))
  }

  return (
    <div className="page graph-page">

      <ErrorBoundary what="The canvas">
        <AppGraph
          canvasRef={canvasRef}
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
        {loadedRef &&
          <>
            {' - '}
            <a href={repositoryUrl(loadedRef)} target="_blank" rel="noopener noreferrer" title="Open on GitHub">
              {loadedRef.owner} - {loadedRef.repo}
            </a>
          </>
        }
        {loadedLocal !== undefined && <>{' - '}{loadedLocal}</>}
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
        { label: 'New patch', icon: <NewIcon size={20} />, shortcut: 'N', onSelect: newPatch },
        { label: 'Save patch', icon: <SaveIcon size={20} />, shortcut: 'S', onSelect: () => setDialog('save') },
        { label: 'Load patch', icon: <LoadIcon size={20} />, shortcut: 'O', onSelect: () => setDialog('load') },
        { label: 'MIDI learn', icon: <MidiIcon size={20} />, shortcut: 'M', onSelect: () => midiLearn.start(onMidiLearned) },
        { label: 'Libraries', icon: <LibrariesIcon size={20} />, shortcut: 'L', onSelect: openLibraries },
        { label: 'Showcase', icon: <ShowcaseIcon size={20} />, onSelect: openShowcase },
        { label: 'Settings', icon: <SettingsIcon size={20} />, onSelect: () => setDialog('settings') },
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

      {dialog == 'new' &&
        <NewPatchDialog onConfirm={startNew} onClose={() => setDialog(null)}/>
      }

      {dialog == 'save' &&
        <SavePatchDialog
          name={patchName}
          serialize={graph.serialize}
          onSaved={onSaved}
          onPublished={onPublished}
          onClose={() => setDialog(null)}
        />
      }

      {dialog == 'load' &&
        <LoadPatchDialog onLoad={loadLocalPatch} onDeleted={onDeletedLocal} onClose={() => setDialog(null)}/>
      }

      {dialog == 'settings' &&
        <SettingsDialog
          latencyHint={audio.latencyHint}
          onLatencyHint={audio.setLatencyHint}
          latency={audio.latency}
          onClose={() => setDialog(null)}
        />
      }

      {pendingShare &&
        <OpenSharedDialog
          key={formatSharedRef(pendingShare)}
          sharedRef={pendingShare}
          onLoad={loadShared}
          onCancel={declineShared}
        />
      }

      <Notices/>

      <Outlet context={docsContext}/>
    </div>
  )
}