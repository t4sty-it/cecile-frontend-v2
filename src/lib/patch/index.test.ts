import { describe, expect, test } from "bun:test"
import { Node } from "@/data/Node"
import { Param } from "@/data/Param"
import { graphOf } from "@/lib/graph"
import { execProgram } from "@/lib/lang"
import * as p from "@/data/Point"
import { fromSaved, Patch, PatchError, toSaved } from "."

const node = (id: string, extra: Partial<Node> = {}): Node =>
  ({ id, name: id, position: { x: 10, y: 20 }, ...extra })

const param = (id: string, parentId: string, extra: Partial<Param> = {}): Param =>
  ({ id, parentId, name: id, type: 'input', dataType: 'number', ...extra })

function catchThrown(fn: () => unknown): unknown {
  try {
    fn()
    return undefined
  } catch (e) {
    return e
  }
}

const roundTrip =(patch: Patch) => fromSaved(JSON.parse(JSON.stringify(toSaved(patch))))

const makePatch = (): Patch => {
  const params = [
    param('osc.out', 'osc', { type: 'output', dataType: 'signal' }),
    param('osc.freq', 'osc', { value: 440 }),
    param('osc.type', 'osc', { dataType: 'string', value: 'saw', options: [{ value: 'saw', label: 'Saw' }] }),
    param('gain.in', 'gain', { dataType: 'signal' }),
  ]
  const { definitions } = execProgram(
    'saw := ( osc > outlet )', graphOf<Node, Param>([], [], []), {}, p.of(0, 0), {})
  return {
    nodes: [node('osc', { label: 'lfo', parentId: 'g' }), node('gain'), node('g', { group: true })],
    params,
    edges: [{ src: params[0], dst: params[3] }],
    definitions,
    modules: {},
  }
}

describe('patch', () => {
  test('survives a JSON round trip', () => {
    const patch = makePatch()
    expect(Object.keys(patch.definitions)).toEqual(['saw'])
    expect(roundTrip(patch)).toEqual(patch)
  })

  test('loaded edges point at the loaded params', () => {
    const loaded = roundTrip(makePatch())
    expect(loaded.edges[0].src).toBe(loaded.params[0])
    expect(loaded.edges[0].dst).toBe(loaded.params[3])
  })

  test('file values are dropped', () => {
    const file = param('s.file', 's', { dataType: 'file', value: new File([], 'kick.wav') })
    const patch: Patch = { nodes: [node('s')], params: [file], edges: [], definitions: {}, modules: {} }
    expect(roundTrip(patch).params[0].value).toBeUndefined()
  })

  test('rejects unknown versions', () => {
    expect(catchThrown(() => fromSaved({ ...toSaved(makePatch()), version: 3 }))).toBeInstanceOf(PatchError)
    expect(catchThrown(() => fromSaved('nope'))).toBeInstanceOf(PatchError)
  })

  test('rejects dangling references', () => {
    const saved = toSaved(makePatch())
    const missingParam = { ...saved, edges: [{ src: 'osc.out', dst: 'missing' }] }
    const missingNode = { ...saved, nodes: saved.nodes.filter(n => n.id != 'gain') }
    expect(catchThrown(() => fromSaved(missingParam))).toBeInstanceOf(PatchError)
    expect(catchThrown(() => fromSaved(missingNode))).toBeInstanceOf(PatchError)
  })
})

describe('patch modules', () => {
  const ref = { package: '@alice/wavefolder', version: '1.2.0', kind: 'worklet' as const, integrity: 'sha256-abc' }

  test('survive a JSON round trip', () => {
    const patch = { ...makePatch(), modules: { wf: ref } }
    expect(roundTrip(patch).modules).toEqual({ wf: ref })
  })

  test('version 1 patches load without modules', () => {
    const { modules: _, ...v1 } = { ...toSaved(makePatch()), version: 1 }
    expect(fromSaved(v1).modules).toEqual({})
  })

  test('invalid module refs are rejected', () => {
    const saved = { ...toSaved(makePatch()), modules: { wf: { ...ref, kind: 'native' } } }
    expect(catchThrown(() => fromSaved(saved))).toBeInstanceOf(PatchError)
  })
})
