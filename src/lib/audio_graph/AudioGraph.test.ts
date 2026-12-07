import { beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import type { Param } from '@/data/Param'
import type { Edge } from '@/data/Edge'
import type { AudioGraph as AudioGraphType, AudioGraphData } from './AudioGraph'
import type { CustomAudioNode as CustomAudioNodeType } from '@/lib/commands/node/custom'

// Just enough of the Web Audio API for the reconciler: nodes record what
// they're connected to, params record the values set on them.

class FakeAudioParam {
  value = 0
  sets: number[] = []
  setValueAtTime(v: number) {
    this.value = v
    this.sets.push(v)
  }
}

class FakeAudioNode {
  connections = new Set<unknown>()
  context: unknown
  constructor(context: unknown) { this.context = context }
  connect(dst: unknown) {
    this.connections.add(dst)
    return dst
  }
  disconnect(dst?: unknown) {
    if (dst === undefined) return this.connections.clear()
    if (!this.connections.delete(dst)) throw new Error('not connected')
  }
}

class FakeGainNode extends FakeAudioNode {
  gain = new FakeAudioParam()
  constructor(context: unknown, options?: { gain?: number }) {
    super(context)
    this.gain.value = options?.gain ?? 1
  }
}

class FakeAudioContext {
  currentTime = 0
  state = 'running'
  closed = false
  latencyHint: unknown
  constructor(options?: { latencyHint?: unknown }) {
    this.latencyHint = options?.latencyHint
  }
  close() {
    this.closed = true
    return Promise.resolve()
  }
}

let AudioGraph: typeof AudioGraphType
let TestNode: new (actx: AudioContext) => CustomAudioNodeType & { freq: FakeAudioParam, wasDisposed: boolean }

beforeAll(async () => {
  // the reconciler's debug log
  console.debug = () => {}
  Object.assign(globalThis, {
    AudioNode: FakeAudioNode,
    AudioParam: FakeAudioParam,
    GainNode: FakeGainNode,
    AudioContext: FakeAudioContext,
    AudioScheduledSourceNode: class extends FakeAudioNode {},
    AudioWorkletNode: class extends FakeAudioNode {},
  })
  const graphModule = await import('./AudioGraph')
  AudioGraph = graphModule.AudioGraph
  const { CustomAudioNode } = await import('@/lib/commands/node/custom')

  // an inlet, a number param and an outlet
  TestNode = class extends CustomAudioNode {
    freq = new FakeAudioParam() as unknown as FakeAudioParam
    wasDisposed = false
    constructor(actx: AudioContext) {
      super(actx)
      this.params = { input: this, freq: this.freq as unknown as AudioParam, output: this.out }
    }
    dispose() {
      this.wasDisposed = true
      super.dispose()
    }
  }
})

const params = (id: string, freq = 440): Param[] => [
  { id: `${id}.in`, parentId: id, name: 'input', type: 'input', dataType: 'signal' },
  { id: `${id}.freq`, parentId: id, name: 'freq', type: 'input', dataType: 'number', value: freq },
  { id: `${id}.out`, parentId: id, name: 'output', type: 'output', dataType: 'signal' },
]

const edge = (src: Param, dst: Param): Edge => ({ src, dst })

let graph: AudioGraphType
let built: Map<string, InstanceType<typeof TestNode>>

beforeEach(() => {
  graph = new AudioGraph()
  built = new Map()
  graph.resolve = name => name == 'test'
    ? actx => {
      const n = new TestNode(actx)
      built.set(`#${built.size}`, n)
      return n
    }
    : undefined
  graph.init()
})

const nodes = (...ids: string[]) => ids.map(id => ({ id, name: 'test' }))
const nth = (i: number) => built.get(`#${i}`)!

describe('AudioGraph.reconcile', () => {
  test('builds nodes, sets their params and connects their edges', () => {
    const [a, b] = [params('a', 220), params('b')]
    graph.reconcile({ nodes: nodes('a', 'b'), params: [...a, ...b], edges: [edge(a[2], b[0])] })

    expect(nth(0).freq.value).toBe(220)
    expect(nth(1).freq.value).toBe(440)
    // the outlet (`out`) feeds the next node, which is its own inlet
    expect((nth(0).params.output as unknown as FakeAudioNode).connections.has(nth(1))).toBe(true)
  })

  test("doesn't set params again when they're the same objects", () => {
    const a = params('a')
    const data: AudioGraphData = { nodes: nodes('a'), params: a, edges: [] }
    graph.reconcile(data)
    graph.reconcile({ ...data, nodes: nodes('a') })
    expect(nth(0).freq.sets).toEqual([440])

    graph.reconcile({ ...data, params: a.map(p => p.name == 'freq' ? { ...p, value: 880 } : p) })
    expect(nth(0).freq.sets).toEqual([440, 880])
  })

  test('removing an edge disconnects it, removing a node disposes it', () => {
    const [a, b] = [params('a'), params('b')]
    graph.reconcile({ nodes: nodes('a', 'b'), params: [...a, ...b], edges: [edge(a[2], b[0])] })
    graph.reconcile({ nodes: nodes('a', 'b'), params: [...a, ...b], edges: [] })
    expect((nth(0).params.output as unknown as FakeAudioNode).connections.size).toBe(0)

    graph.reconcile({ nodes: nodes('a'), params: a, edges: [] })
    expect(nth(1).wasDisposed).toBe(true)
  })

  test('applies everything else when an edge fails, and reports it once', () => {
    const [a, b] = [params('a'), params('b')]
    // a param the node doesn't have: it can't be built, nor wired to
    const ghost: Param = { id: 'b.ghost', parentId: 'b', name: 'ghost', type: 'input', dataType: 'signal' }
    const data: AudioGraphData = {
      nodes: nodes('a', 'b'),
      params: [...a, ...b, ghost],
      edges: [edge(a[2], ghost), edge(a[2], b[0])],
    }

    expect(() => graph.reconcile(data)).toThrow("couldn't connect output to ghost")
    const out = nth(0).params.output as unknown as FakeAudioNode
    expect(out.connections.has(nth(1))).toBe(true)

    // known failures aren't reported again
    expect(() => graph.reconcile(data)).not.toThrow()

    // the edge that did connect was recorded: removing it disconnects it
    graph.reconcile({ ...data, edges: [edge(a[2], ghost)] })
    expect(out.connections.size).toBe(0)
  })

  test('nodes without a builder become placeholders, rebuilt once invalidated', () => {
    const a = params('a')
    graph.reconcile({ nodes: [{ id: 'a', name: 'missing' }], params: a, edges: [] })
    expect(built.size).toBe(0)
    expect(graph.builtNodes()).toEqual([])

    graph.invalidate(['a'])
    graph.reconcile({ nodes: nodes('a'), params: a, edges: [] })
    expect(built.size).toBe(1)
    expect(nth(0).freq.value).toBe(440)
  })

  test('close() closes the context and forgets the graph', () => {
    const a = params('a')
    graph.reconcile({ nodes: nodes('a'), params: a, edges: [] })
    const context = graph.context as unknown as FakeAudioContext
    graph.close()
    expect(context.closed).toBe(true)
    expect(graph.context).toBeUndefined()
    expect(graph.builtNodes()).toEqual([])
  })

  test('a new latency hint restarts a running context, which rebuilds the graph', () => {
    const a = params('a')
    graph.reconcile({ nodes: nodes('a'), params: a, edges: [] })
    const old = graph.context as unknown as FakeAudioContext
    expect(old.latencyHint).toBe('interactive')

    expect(graph.setLatencyHint('interactive')).toBe(false)
    expect(graph.context as unknown).toBe(old)

    expect(graph.setLatencyHint('playback')).toBe(true)
    expect(old.closed).toBe(true)
    const context = graph.context as unknown as FakeAudioContext
    expect(context.latencyHint).toBe('playback')

    graph.reconcile({ nodes: nodes('a'), params: a, edges: [] })
    expect(built.size).toBe(2)
    expect(nth(1).freq.value).toBe(440)
  })

  test('a latency hint set before init() is used for the first context', () => {
    const fresh = new AudioGraph()
    expect(fresh.setLatencyHint('balanced')).toBe(false)
    fresh.init()
    expect((fresh.context as unknown as FakeAudioContext).latencyHint).toBe('balanced')
  })
})
