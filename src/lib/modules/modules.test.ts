import { afterAll, afterEach, describe, expect, test } from "bun:test"
import { CommandError } from "@/lib/lang/exec"
import { parseImport, splitVersion } from "./spec"
import { ManifestError, parseManifest, WorkletManifest } from "./manifest"
import { parseAbstraction } from "./abstraction"
import { applyImports, checkDefinitions, definedNamesOf, importsOf, isSatisfied } from "./imports"
import { prelude } from "./prelude"
import { integrityOf } from "./fetch"
import { LoadedModule, ModuleRef } from "./registry"
import { parse } from "@/lib/lang/parser"

function catchThrown(fn: () => unknown): unknown {
  try {
    fn()
    return undefined
  } catch (e) {
    return e
  }
}

describe('#import specs', () => {
  test('scoped package, version and alias', () => {
    expect(parseImport(['@alice/wavefolder@1.2.0', 'as', 'wf']))
      .toEqual({ package: '@alice/wavefolder', version: '1.2.0', alias: 'wf' })
  })

  test('the alias defaults to the last segment of the name', () => {
    expect(parseImport(['@alice/wavefolder'])).toEqual({ package: '@alice/wavefolder', version: undefined, alias: 'wavefolder' })
    expect(parseImport(['wavefolder@latest']).alias).toBe('wavefolder')
  })

  test('the version follows the last @ but the scope\'s', () => {
    expect(splitVersion('@alice/wf')).toEqual(['@alice/wf', undefined])
    expect(splitVersion('@alice/wf@2.0.0-beta.1')).toEqual(['@alice/wf', '2.0.0-beta.1'])
    expect(splitVersion('wf@1.0.0')).toEqual(['wf', '1.0.0'])
  })

  test('malformed imports are command errors', () => {
    for (const args of [[], ['a', 'b'], ['a', 'like', 'b'], ['Alice'], ['a@^1.0.0'], ['a', 'as', '9lives'], ['some.pkg']])
      expect(catchThrown(() => parseImport(args))).toBeInstanceOf(CommandError)
  })

  test('only top-level #import lines are collected', () => {
    const lines = parse('#import @alice/wf as wf\n#log hi\nosc > out\nx := ( osc )') as unknown[]
    expect(importsOf(lines).map(s => s.alias)).toEqual(['wf'])
    expect(definedNamesOf(lines)).toEqual(['x'])
  })
})

describe('manifests', () => {
  const worklet = {
    api: 1, kind: 'worklet', main: 'dist/processor.js', processor: 'folder',
    params: [
      { name: 'input', type: 'input', dataType: 'signal' },
      { name: 'fold', type: 'input', dataType: 'number', value: 2, min: 0 },
      { name: 'shape', type: 'param', dataType: 'string', options: [{ value: 'sin', label: 'Sine' }] },
      { name: 'output', type: 'output', dataType: 'signal' },
    ],
  }

  test('a worklet manifest keeps its params, with defaults', () => {
    const m = parseManifest(worklet) as WorkletManifest
    expect(m.category).toBe('Processors')
    expect(m.params[1]).toEqual({ name: 'fold', type: 'input', dataType: 'number', value: 2, min: 0 })
  })

  test('an abstraction only needs a main file', () => {
    expect(parseManifest({ api: 1, kind: 'abstraction', main: 'voice.cecile' }))
      .toEqual({ api: 1, kind: 'abstraction', main: 'voice.cecile' })
  })

  test('bad manifests are rejected', () => {
    const bad = [
      undefined,
      { ...worklet, api: 2 },
      { ...worklet, kind: 'native' },
      { ...worklet, main: '../../etc/passwd' },
      { ...worklet, main: 'https://evil.example/x.js' },
      { ...worklet, category: 'Groups' },
      { ...worklet, params: [{ name: 'f', type: 'input', dataType: 'file' }] },
      { ...worklet, params: [{ name: 'f', type: 'output', dataType: 'number' }] },
      { ...worklet, params: [{ name: 'bad name', type: 'input', dataType: 'signal' }] },
    ]
    for (const m of bad) expect(catchThrown(() => parseManifest(m))).toBeInstanceOf(ManifestError)
  })
})

describe('abstractions', () => {
  test('a program becomes a group body', () => {
    expect(parseAbstraction('osc > inlet\nosc > outlet')).toHaveLength(2)
  })

  test('meta commands and help are refused', () => {
    expect(catchThrown(() => parseAbstraction('#import other'))).toBeInstanceOf(ManifestError)
    expect(catchThrown(() => parseAbstraction('osc ?'))).toBeInstanceOf(ManifestError)
    expect(catchThrown(() => parseAbstraction('osc >'))).toBeInstanceOf(ManifestError)
  })
})

describe('applying imports', () => {
  const ref = (pkg: string, version = '1.0.0', kind: ModuleRef['kind'] = 'worklet'): ModuleRef =>
    ({ package: pkg, version, kind, integrity: 'sha256-x' })
  const workletModule = (r: ModuleRef) => ({ ref: r, url: 'blob:x', processor: 'p' }) as unknown as LoadedModule
  const abstraction = (r: ModuleRef) => ({ ref: r, body: parseAbstraction('osc > outlet') }) as unknown as LoadedModule
  const empty = { imports: {}, definitions: {} }

  test('a worklet module is recorded under its alias', () => {
    const r = ref('@alice/wf')
    const state = applyImports(empty, [{ spec: parseImport(['@alice/wf', 'as', 'wf']), module: workletModule(r) }], [])
    expect(state).toEqual({ imports: { wf: r }, definitions: {} })
  })

  test('an abstraction also becomes a definition', () => {
    const r = ref('voice', '1.0.0', 'abstraction')
    const state = applyImports(empty, [{ spec: parseImport(['voice']), module: abstraction(r) }], [])
    expect(Object.keys(state.definitions)).toEqual(['voice'])
  })

  test('re-importing what the patch has is a no-op', () => {
    const r = ref('@alice/wf')
    const state = { imports: { wf: r }, definitions: {} }
    expect(isSatisfied(parseImport(['@alice/wf', 'as', 'wf']), state.imports)).toBe(true)
    expect(isSatisfied(parseImport(['@alice/wf@2.0.0', 'as', 'wf']), state.imports)).toBe(false)
    expect(applyImports(state, [{ spec: parseImport(['@alice/wf', 'as', 'wf']) }], [])).toEqual(state)
  })

  test('aliases never shadow anything', () => {
    const r = ref('@alice/wf')
    const m = workletModule(r)
    const clash = (state: typeof empty, spec: string[], builtins: string[] = []) =>
      catchThrown(() => applyImports(state, [{ spec: parseImport(spec), module: m }], builtins))

    expect(clash(empty, ['@alice/wf', 'as', 'gain'], ['gain'])).toBeInstanceOf(CommandError)
    expect(clash({ imports: {}, definitions: { wf: [] as never } }, ['@alice/wf', 'as', 'wf'])).toBeInstanceOf(CommandError)
    expect(clash({ imports: { wf: ref('@bob/wf') }, definitions: {} }, ['@alice/wf', 'as', 'wf'])).toBeInstanceOf(CommandError)
    expect(clash({ imports: { wf: ref('@alice/wf', '0.9.0') }, definitions: {} }, ['@alice/wf@1.0.0', 'as', 'wf'])).toBeInstanceOf(CommandError)
    expect(catchThrown(() => checkDefinitions(['wf'], { wf: r }))).toBeInstanceOf(CommandError)
  })
})

describe('integrity', () => {
  test('is the SRI sha256 of the text', async () => {
    // echo -n abc | openssl dgst -sha256 -binary | base64
    expect(await integrityOf('abc')).toBe('sha256-ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=')
  })
})

// runs the prelude and a module against a fake AudioWorkletGlobalScope
describe('worklet prelude', () => {
  type Listener = (e: { data: unknown }) => void
  class FakeProcessor {
    port = {
      listeners: [] as Listener[],
      addEventListener(_: string, l: Listener) { this.listeners.push(l) },
      start() {},
      post(data: unknown) { this.listeners.forEach(l => l({ data })) },
    }
  }
  const registered = new Map<string, new () => FakeProcessor & { process: () => boolean, onParam?: unknown }>()
  const g = globalThis as Record<string, unknown>
  g.registerProcessor = (name: string, C: never) => registered.set(name, C)
  afterEach(() => registered.clear())
  afterAll(() => { delete g.registerProcessor })

  const manifest = parseManifest({
    api: 1, kind: 'worklet', main: 'p.js', processor: 'folder',
    params: [{ name: 'fold', type: 'input', dataType: 'number', value: 3 }, { name: 'output', type: 'output', dataType: 'signal' }],
  }) as WorkletManifest

  const load = (source: string) =>
    new Function('AudioWorkletProcessor', prelude('@alice/wf@1.0.0', manifest) + '\n' + source)(FakeProcessor)

  test('namespaces the processor and injects the descriptors', () => {
    load(`registerProcessor('folder', class extends AudioWorkletProcessor { process() { return true } })`)
    const C = registered.get('@alice/wf@1.0.0:folder') as unknown as { parameterDescriptors: unknown }
    expect(C).toBeDefined()
    expect(C.parameterDescriptors).toEqual([{ name: 'fold', defaultValue: 0, automationRate: 'a-rate' }])
  })

  test('dispose stops the processor; string params reach onParam', () => {
    load(`registerProcessor('folder', class extends AudioWorkletProcessor {
      process() { return true }
      onParam(name, value) { this.got = [name, value] }
    })`)
    const p = new (registered.get('@alice/wf@1.0.0:folder')!)() as FakeProcessor & { process: () => boolean, got?: unknown }
    p.port.post({ cecileParam: 'shape', value: 'sin' })
    expect(p.got).toEqual(['shape', 'sin'])
    expect(p.process()).toBe(true)
    p.port.post({ dispose: true })
    expect(p.process()).toBe(false)
  })
})
