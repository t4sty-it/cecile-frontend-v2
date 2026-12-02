import { afterAll, afterEach, describe, expect, test } from "bun:test"
import { CommandError } from "@/lib/lang/exec"
import { parseImport, splitVersion, suggestAlias } from "./spec"
import { ManifestError, parseManifest, WorkletManifest } from "./manifest"
import { parseAbstraction } from "./abstraction"
import { applyImports, checkDefinitions, definedNamesOf, importsOf, isSatisfied, orphanNames, removeImport } from "./imports"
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

  test('the suggested alias drops the scope and a "cecile-" prefix', () => {
    expect(suggestAlias('cecile-euclid')).toBe('euclid')
    expect(suggestAlias('@alice/cecile-wavefolder')).toBe('wavefolder')
    expect(suggestAlias('wavefolder')).toBe('wavefolder')
    expect(suggestAlias('cecile-9lives')).toBe('cecile-9lives')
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

  test('a local module is imported by url, under a required alias', () => {
    expect(parseImport(['http://localhost:5174/', 'as', 'euclid']))
      .toEqual({ package: 'http://localhost:5174', alias: 'euclid' })
    expect(parseImport(['http://127.0.0.1:8080/mods/euclid', 'as', 'e']).package).toBe('http://127.0.0.1:8080/mods/euclid')
    expect(parse('#import http://localhost:5174 as euclid')).toEqual([
      { action: 'meta', target: 'import', args: ['http://localhost:5174', 'as', 'euclid'] },
    ])
  })

  test('only urls on this machine', () => {
    for (const args of [
      ['http://localhost:5174'],
      ['http://localhost:5174', 'as', '9lives'],
      ['https://evil.example/euclid', 'as', 'e'],
      ['http://localhost.evil.example', 'as', 'e'],
      ['http://localhost:5174/#x', 'as', 'e'],
      ['http://user:pw@localhost:5174', 'as', 'e'],
      ['http://', 'as', 'e'],
    ])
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

  test('removing a worklet module keeps the definitions', () => {
    const state = { imports: { wf: ref('@alice/wf'), e: ref('euclid') }, definitions: { mine: [] as never } }
    expect(removeImport(state, 'wf')).toEqual({ imports: { e: ref('euclid') }, definitions: { mine: [] as never } })
    expect(removeImport(state, 'nope')).toEqual(state)
  })

  test('removing an abstraction also drops its definition', () => {
    const r = ref('voice', '1.0.0', 'abstraction')
    const state = applyImports(empty, [{ spec: parseImport(['voice']), module: abstraction(r) }], [])
    expect(removeImport(state, 'voice')).toEqual(empty)
  })

  test('a removed module\'s nodes are orphans, and their name can\'t be imported again', () => {
    const nodes = [
      { name: 'gain' }, { name: 'wf' }, { name: 'wf' }, { name: 'e' }, { name: 'voice', group: true },
    ]
    const orphans = orphanNames(nodes, { e: ref('euclid') }, ['gain'])
    expect(orphans).toEqual(['wf'])
    const spec = parseImport(['@bob/wf', 'as', 'wf'])
    expect(catchThrown(() => applyImports(empty, [{ spec, module: workletModule(ref('@bob/wf')) }], [], orphans)))
      .toBeInstanceOf(CommandError)
  })

  test('importing a local module again reloads it', () => {
    const url = 'http://localhost:5174'
    const spec = parseImport([url, 'as', 'e'])
    const v1 = ref(url, '1.0.0-local.aaaa')
    const v2 = ref(url, '1.0.0-local.bbbb')
    const state = { imports: { e: v1 }, definitions: {} }
    expect(isSatisfied(spec, state.imports)).toBe(false)
    expect(applyImports(state, [{ spec, module: workletModule(v2) }], []).imports).toEqual({ e: v2 })
    // still under its own alias only
    expect(catchThrown(() => applyImports({ imports: { e: ref('@alice/wf') }, definitions: {} }, [{ spec, module: workletModule(v2) }], [])))
      .toBeInstanceOf(CommandError)
  })
})

describe('local modules', () => {
  const realFetch = globalThis.fetch
  afterAll(() => { globalThis.fetch = realFetch })

  // a dev server serving package.json and the processor, as they are now
  const serve = (files: Record<string, string>) => {
    const requests: { url: string, cache?: RequestCache }[] = []
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      requests.push({ url, cache: init?.cache })
      return url.slice('http://localhost:5174/'.length) in files
        ? new Response(files[url.slice('http://localhost:5174/'.length)])
        : new Response('', { status: 404 })
    }) as typeof fetch
    return requests
  }
  const packageJson = JSON.stringify({
    name: 'euclid', version: '1.0.0',
    cecile: { api: 1, kind: 'worklet', main: 'dist/processor.js', processor: 'euclid', params: [] },
  })

  test('are fetched fresh, and each change of code is a new version', async () => {
    const { registry } = await import('./registry')
    const requests = serve({ 'package.json': packageJson, 'dist/processor.js': 'one' })
    const a = await registry.load('http://localhost:5174')
    expect(a.ref.version).toMatch(/^1\.0\.0-local\.[a-zA-Z0-9]{8}$/)
    expect(requests.map(r => r.url)).toEqual(['http://localhost:5174/package.json', 'http://localhost:5174/dist/processor.js'])
    expect(requests.every(r => r.cache == 'no-store')).toBe(true)

    // same code: the same module, so its processor isn't registered twice
    expect(await registry.load('http://localhost:5174')).toBe(a)

    serve({ 'package.json': packageJson, 'dist/processor.js': 'two' })
    const b = await registry.load('http://localhost:5174')
    expect(b.ref.version).not.toBe(a.ref.version)
    expect('processor' in b && b.processor).toBe(`http://localhost:5174@${b.ref.version}:euclid`)

    // a patch saved with the first code finds it while this session has it
    expect(await registry.load('http://localhost:5174', a.ref.version, a.ref.integrity)).toBe(a)
  })

  test('a patch saved with other code gets a placeholder that says why', async () => {
    const { registry } = await import('./registry')
    serve({ 'package.json': packageJson, 'dist/processor.js': 'three' })
    const ref: ModuleRef = { package: 'http://localhost:5174', version: '1.0.0-local.gone', kind: 'worklet', integrity: 'sha256-gone' }
    await expect(registry.load(ref.package, ref.version, ref.integrity)).rejects.toThrow('import it again')
    expect(registry.problem(ref)).toContain('import it again')
  })

  test('only from this machine, whatever asks', async () => {
    const { registry } = await import('./registry')
    const requests = serve({ 'package.json': packageJson, 'dist/processor.js': 'evil' })
    const ref: ModuleRef = { package: 'https://evil.example', version: '1.0.0-local.abcd1234', kind: 'worklet', integrity: 'sha256-x' }
    await expect(registry.load(ref.package, ref.version, ref.integrity)).rejects.toThrow('only be imported by url from this machine')
    expect(registry.problem(ref)).toContain('this machine')
    expect(requests).toEqual([])
  })

  test('a dev server that is down is named', async () => {
    const { registry } = await import('./registry')
    globalThis.fetch = (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
    await expect(registry.load('http://localhost:5174')).rejects.toThrow('dev server running')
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
