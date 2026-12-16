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
    expect(catchThrown(() => fromSaved({ ...toSaved(makePatch()), version: 4 }))).toBeInstanceOf(PatchError)
    expect(catchThrown(() => fromSaved('nope'))).toBeInstanceOf(PatchError)
  })

  test('definitions saved before they had arguments load without any', () => {
    const patch = makePatch()
    const { body } = patch.definitions.saw
    expect(fromSaved({ ...toSaved(patch), version: 2, definitions: { saw: body } }).definitions)
      .toEqual({ saw: { args: [], body } })
    expect(catchThrown(() => fromSaved({ ...toSaved(patch), definitions: { saw: body } }))).toBeInstanceOf(PatchError)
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
    const { modules: _, ...v1 } = { ...toSaved({ ...makePatch(), definitions: {} }), version: 1 }
    expect(fromSaved(v1).modules).toEqual({})
  })

  test('invalid module refs are rejected', () => {
    const saved = { ...toSaved(makePatch()), modules: { wf: { ...ref, kind: 'native' } } }
    expect(catchThrown(() => fromSaved(saved))).toBeInstanceOf(PatchError)
  })

  test('only modules #import could load: npm, or this machine', () => {
    const load = (r: Partial<typeof ref>) => () => fromSaved({ ...toSaved(makePatch()), modules: { wf: { ...ref, ...r } } })
    for (const pkg of ['https://evil.example', 'http://localhost.evil.example', 'http://localhost:5174/?x', '../gh/evil/repo', 'Upper'])
      expect(catchThrown(load({ package: pkg }))).toBeInstanceOf(PatchError)
    expect(catchThrown(load({ version: '1.0.0/../../gh/evil/repo@1' }))).toBeInstanceOf(PatchError)
    expect(String(catchThrown(load({ package: 'https://evil.example' })))).toContain('wf')

    for (const pkg of ['http://localhost:5174', 'http://127.0.0.1:5174/sub', 'http://[::1]:5174'])
      expect(fromSaved(toSaved({ ...makePatch(), modules: { wf: { ...ref, package: pkg, version: '1.0.0-local.abcd1234' } } })).modules.wf.package).toBe(pkg)
  })
})
