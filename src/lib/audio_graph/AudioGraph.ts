import { Param, isNumberParamData, isStringParamData, isFileParamData } from "@/data/Param"
import { setOf, subtract, innerJoin, valuesOf, valueOf, union, IdSet, length } from "@/lib/set"
import { Node } from "@/data/Node"
import { Box, boxOf, unbox } from "@/lib/box"
import { Edge } from "@/data/Edge"
import { AudioValue, AudioFileValue, CustomAudioNode } from "../commands/node/custom"
import { Placeholder } from "./Placeholder"
import { edgeKey } from "@/lib/id"

export type NodeBuilderFunc = (actx: AudioContext) => CustomAudioNode

// what the audio graph needs of a node: not its position, so moving nodes
// around doesn't make a new graph to reconcile
export type AudioNodeSpec = Pick<Node, 'id' | 'name'>
export type AudioGraphData = { nodes: AudioNodeSpec[], params: Param[], edges: Edge[] }
const edgeId = (edge: Edge) => edgeKey(edge.src.id, edge.dst.id)

type AudioParamValue = AudioNode | AudioParam | AudioValue | AudioFileValue

// some params or edges couldn't be applied; everything else was
export class AudioGraphError extends Error {}

function isAudioFileValue(v: unknown): v is AudioFileValue {
  return typeof v == 'object' && v != null && 'setFile' in v
}
// with the ids of the params it connects
type AudioEdge = {src: AudioNode, dst: AudioNode | AudioParam, srcId: string, dstId: string}

// the DOM typings take a node or a param in separate overloads, not a union
const connect = (src: AudioNode, dst: AudioNode | AudioParam) =>
  dst instanceof AudioParam ? src.connect(dst) : src.connect(dst)
const disconnect = (src: AudioNode, dst: AudioNode | AudioParam) =>
  dst instanceof AudioParam ? src.disconnect(dst) : src.disconnect(dst)

const errorMessage = (e: unknown) => e instanceof Error ? e.message : String(e)

export class AudioGraph {

  // the builder for a node type; nodes without one become placeholders
  public resolve: (name: string) => NodeBuilderFunc | undefined = () => undefined

  // told when a node is created or one of its values changes, e.g. to know
  // which module to blame when the audio thread hangs
  private touchListeners = new Set<(node: { id: string, name: string }) => void>()

  public onTouch(listener: (node: { id: string, name: string }) => void): () => void {
    this.touchListeners.add(listener)
    return () => { this.touchListeners.delete(listener) }
  }

  private touch(node: { id: string, name: string }) {
    this.touchListeners.forEach(l => l(node))
  }

  private actx?: AudioContext

  // how much latency the context may trade for fewer dropouts; fixed for a
  // context's life
  private latencyHint: AudioContextLatencyCategory = 'interactive'

  // A running context starts over with the new value, telling whether it did
  // (then the next reconcile rebuilds everything, see reset)
  public setLatencyHint(hint: AudioContextLatencyCategory): boolean {
    if (hint == this.latencyHint) return false
    this.latencyHint = hint
    if (this.actx == null) return false
    this.reset()
    return true
  }

  private newContext() {
    return new AudioContext({ latencyHint: this.latencyHint })
  }

  // the context's output latency in seconds, where the browser reports it
  public get latency(): number | undefined {
    if (this.actx?.baseLatency == null) return undefined
    return this.actx.baseLatency + (this.actx.outputLatency || 0)
  }

  private nodes = setOf<Box<CustomAudioNode>>([], () => '')
  private params = setOf<Box<AudioParamValue>>([], () => '')
  private edges = setOf<Box<AudioEdge>>([], () => '')
  private lastFiles = new Map<string, File>()
  // the param each audio param was last set from: params are immutable, so
  // the same object means nothing to update
  private applied = new Map<string, Param>()

  // what was built for each node: its type, its params' ids, and whether it's
  // a placeholder (and if so, whether because its builder threw: those aren't
  // retried on every reconcile)
  private nodeNames = new Map<string, string>()
  private paramIdsByNode = new Map<string, string[]>()
  private placeholders = new Set<string>()
  private broken = new Set<string>()
  // params and edges that couldn't be built or updated, by id, with why
  private failures = new Map<string, string>()

  public init() {
    if (this.actx == null) {
      this.actx = this.newContext()
      console.debug('audio context initialized')
    }
    // a context made without a user gesture (see reset) starts suspended
    else if (this.actx.state == 'suspended') this.actx.resume()
  }

  public get context(): AudioContext | undefined {
    return this.actx
  }

  public reconcile(graph: AudioGraphData) {

    this.ensureAudioContext()

    // a module that loaded or got blocked since: rebuild its nodes
    this.invalidate([...this.nodeNames]
      .filter(([id, name]) => !this.broken.has(id) && this.placeholders.has(id) == (this.resolve(name) != null))
      .map(([id]) => id))

    const errors: string[] = []
    const graphParams = setOf(graph.params, p => p.id)
    const graphEdges = setOf(graph.edges, edgeId)

    // failures are only retried once the item leaves the graph and comes back
    this.failures.forEach((_, id) => {
      if (graphParams[id] == null && graphEdges[id] == null) this.failures.delete(id)
    })

    const deletedNodes = this.reconcileNodes(setOf(graph.nodes, n => n.id), graph.params)
    this.reconcileParams(graphParams, errors)
    this.reconcileEdges(graphEdges, errors)

    // only once their edges are gone: disconnecting an edge whose source
    // dispose() already cut would throw
    valuesOf(deletedNodes).forEach(n => {
      unbox(n).dispose()
      this.forget(n.id)
    })

    // everything that could be applied was, and recorded as such: reported
    // once all the rest is consistent
    if (errors.length > 0) throw new AudioGraphError(errors.join('; '))
  }

  // Records a failure on a param or edge, telling whether it's new (so it's
  // reported once, not on every reconcile)
  private fail(id: string, message: string, errors: string[]) {
    if (this.failures.get(id) == message) return
    this.failures.set(id, message)
    errors.push(message)
  }

  // Drops the given nodes, their params and edges, so the next reconcile
  // builds them again, e.g. once their module has loaded or got blocked.
  public invalidate(nodeIds: string[]) {
    const ids = new Set(nodeIds.filter(id => valueOf(this.nodes, id) != null))
    if (ids.size == 0) return
    const paramIds = new Set([...ids].flatMap(id => this.paramIdsByNode.get(id) ?? []))

    const edges = valuesOf(this.edges).filter(e => paramIds.has(e.value.srcId) || paramIds.has(e.value.dstId))
    this.deleteAudioEdges(edges)
    this.edges = subtract(this.edges, setOf(edges, e => e.id))

    edges.forEach(e => this.failures.delete(e.id))

    this.params = subtract(this.params, setOf(valuesOf(this.params).filter(p => paramIds.has(p.id)), p => p.id))
    paramIds.forEach(id => {
      this.lastFiles.delete(id)
      this.applied.delete(id)
      this.failures.delete(id)
    })

    const nodes = valuesOf(this.nodes).filter(n => ids.has(n.id))
    this.nodes = subtract(this.nodes, setOf(nodes, n => n.id))
    nodes.forEach(n => {
      unbox(n).dispose()
      this.forget(n.id)
    })
  }

  // Throws the whole audio graph away for a fresh context, e.g. when the
  // audio thread hangs or the latency changes; the next reconcile rebuilds
  // everything. Without a user gesture the new context starts suspended
  // until the next click.
  public reset() {
    this.actx?.close().catch(() => {})
    this.actx = this.newContext()
    this.forgetAll()
  }

  // Stops the sound and frees the audio thread, e.g. when leaving the
  // editor; init() starts over with a new context.
  public close() {
    this.actx?.close().catch(() => {})
    this.actx = undefined
    this.forgetAll()
  }

  private forgetAll() {
    this.nodes = setOf<Box<CustomAudioNode>>([], () => '')
    this.params = setOf<Box<AudioParamValue>>([], () => '')
    this.edges = setOf<Box<AudioEdge>>([], () => '')
    this.lastFiles.clear()
    this.applied.clear()
    this.nodeNames.clear()
    this.paramIdsByNode.clear()
    this.placeholders.clear()
    this.broken.clear()
    this.failures.clear()
  }

  // the nodes currently built for real, i.e. not as placeholders
  public builtNodes(): { id: string, name: string }[] {
    return [...this.nodeNames]
      .filter(([id]) => !this.placeholders.has(id))
      .map(([id, name]) => ({ id, name }))
  }

  private forget(nodeId: string) {
    this.nodeNames.delete(nodeId)
    this.paramIdsByNode.delete(nodeId)
    this.placeholders.delete(nodeId)
    this.broken.delete(nodeId)
  }

  private ensureAudioContext() {
    if (this.actx == null) throw new Error('Audio graph not initialized')
  }

  private reconcileEdges(graphEdges: IdSet<Edge>, errors: string[]) {
    const edgesToDelete = subtract(this.edges, graphEdges)
    this.deleteAudioEdges(valuesOf(edgesToDelete))
    this.edges = subtract(this.edges, edgesToDelete)

    const edgesToCreate = valuesOf(subtract(graphEdges, this.edges))
      .filter(e => !this.failures.has(edgeId(e)))
    const createdEdges = setOf(
      this.createAudioEdges(edgesToCreate, errors),
      box => box.id
    )
    this.edges = union(this.edges, createdEdges)
  }

  private reconcileParams(graphParams: IdSet<Param>, errors: string[]) {
    const paramsToDelete = subtract(this.params, graphParams)
    if (length(paramsToDelete) > 0)
      console.debug(`deleting ${length(paramsToDelete)} params`)
    valuesOf(paramsToDelete).forEach(p => {
      this.lastFiles.delete(p.id)
      this.applied.delete(p.id)
    })
    this.params = subtract(this.params, paramsToDelete)

    const paramsToCreate = valuesOf(subtract(graphParams, this.params))
      .filter(p => !this.failures.has(p.id))
    if (paramsToCreate.length > 0)
      console.debug(`creating ${paramsToCreate.length} params`)

    const paramsCreated = setOf(
      this.createAudioParams(paramsToCreate, errors),
      box => box.id
    )
    this.params = union(this.params, paramsCreated)

    const paramsToUpdate = innerJoin(this.params, graphParams)
    this.updateParams(valuesOf(paramsToUpdate), errors)
  }

  private reconcileNodes(graphNodes: IdSet<AudioNodeSpec>, params: Param[]): IdSet<Box<CustomAudioNode>> {
    const nodesToCreate = subtract(graphNodes, this.nodes)
    const nodesCreated = setOf(
      valuesOf(nodesToCreate).map(n => this.createAudioNode(n, params.filter(p => p.parentId == n.id))),
      n => n.id
    )
    this.nodes = union(this.nodes, nodesCreated)

    const nodesToDelete = subtract(this.nodes, graphNodes)
    this.nodes = subtract(this.nodes, nodesToDelete)
    return nodesToDelete
  }

  private updateParams(pairs: [Box<AudioParamValue>, Param][], errors: string[]) {
    pairs.forEach(([ap, gp]) => {
      if (this.applied.get(gp.id) === gp) return
      this.applied.set(gp.id, gp)
      try {
        this.updateParam(ap, gp)
        this.failures.delete(gp.id)
      } catch (e) {
        this.fail(gp.id, `couldn't set ${gp.name}: ${errorMessage(e)}`, errors)
      }
    })
  }

  private updateParam(ap: Box<AudioParamValue>, param: Param) {
    if (param.value == null) return
    const audioParam = unbox(ap)
    const touch = () => this.touch({ id: param.parentId, name: this.nodeNames.get(param.parentId) ?? '' })

    if (isNumberParamData(param)) {
      if (audioParam instanceof AudioParam) {

        // prevent useless updates when moving nodes around
        if (Math.abs(audioParam.value - param.value) > 0.00001) {
          console.debug('updating audio param value to', param.value)
          audioParam.setValueAtTime(param.value, this.actx!.currentTime)
          touch()
        }
      }
      else throw new Error('Cannot set number value of non-audioparam')
    }
    if (isStringParamData(param)) {
      if (audioParam instanceof AudioParam)
        throw new Error('Trying to set value of an audio param to a string')
      if (audioParam instanceof AudioNode)
        throw new Error('Trying to set value of an audio node to a string')
      if ('value' in audioParam && audioParam.value != param.value) {
        audioParam.value = param.value
        console.debug('updating string param to', param.value)
        touch()
      }
    }
    if (isFileParamData(param)) {
      if (!isAudioFileValue(audioParam)) throw new Error('Cannot set file value of non-file audio param')

      // prevent re-decoding/re-posting the same file on every reconcile
      // (updateParam runs for every still-live param, not just changed ones)
      const prev = this.lastFiles.get(param.id)
      const file = param.value
      if (prev?.name != file.name || prev?.size != file.size || prev?.lastModified != file.lastModified) {
        this.lastFiles.set(param.id, file)
        audioParam.setFile(file)
      }
    }
  }

  private createAudioNode(gn: AudioNodeSpec, params: Param[]): Box<CustomAudioNode> {
    this.ensureAudioContext()
    const build = this.resolve(gn.name)
    let an: CustomAudioNode | undefined
    try {
      an = build?.(this.actx!)
    } catch (e) {
      console.error(`couldn't build ${gn.name}, using a placeholder`, e)
      this.broken.add(gn.id)
    }
    if (an == null) {
      an = new Placeholder(this.actx!, params)
      this.placeholders.add(gn.id)
    }
    this.nodeNames.set(gn.id, gn.name)
    this.paramIdsByNode.set(gn.id, params.map(p => p.id))
    this.touch({ id: gn.id, name: gn.name })
    return boxOf(an, gn.id)
  }

  // the params that can't be built are left out, and recorded as failures
  private createAudioParams(params: Param[], errors: string[]): Box<AudioParamValue>[] {
    return params.flatMap(param => {
      const audioNode = valueOf(this.nodes, param.parentId)?.value
      const audioParam = audioNode?.params[param.name]
      if (audioParam == null) {
        const node = this.nodeNames.get(param.parentId) ?? param.parentId
        this.fail(param.id, `${node} has no param ${param.name}`, errors)
        return []
      }
      return [boxOf(audioParam, param.id)]
    })
  }

  private deleteAudioEdges(edges: Box<AudioEdge>[]) {
    edges.forEach(e => {
      const {src, dst} = unbox(e)
      try {
        disconnect(src, dst)
        console.debug(`disconnect ${e.id}`)
      } catch (err) {
        // already cut, e.g. by its node's dispose(): nothing left to undo
        console.warn(`couldn't disconnect ${e.id}`, err)
      }
    })
  }

  // the edges that can't be connected are left out, and recorded as failures
  private createAudioEdges(edges: Edge[], errors: string[]): Box<AudioEdge>[] {
    return edges.flatMap(edge => {
      try {
        return [this.createAudioEdge(edge)]
      } catch (e) {
        this.fail(edgeId(edge), `couldn't connect ${edge.src.name} to ${edge.dst.name}: ${errorMessage(e)}`, errors)
        return []
      }
    })
  }

  private createAudioEdge({src, dst}: Edge): Box<AudioEdge> {
    const audioSrc = valueOf(this.params, src.id) ?? valueOf(this.nodes, src.id)
    if (audioSrc == null) throw new Error(`Edge source not found: ${src.id}`)
    const audioDst = valueOf(this.params, dst.id) ?? valueOf(this.nodes, dst.id)
    if (audioDst == null) throw new Error(`Edge destination not found: ${dst.id}`)

    if (!(audioSrc.value instanceof AudioNode)) throw new Error('Edge source is not an audio node')

    if (audioDst.value instanceof AudioNode || audioDst.value instanceof AudioParam) {
      connect(audioSrc.value, audioDst.value)
      console.debug(`connect ${audioSrc.id}:${audioDst.id}`)
    }
    else throw new Error('Edge destination is not an audio node or audio param')

    return boxOf({src: audioSrc.value, dst: audioDst.value, srcId: src.id, dstId: dst.id}, edgeKey(src.id, dst.id))
  }

}