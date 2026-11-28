import { AbstractionBody, parseAbstraction } from "./abstraction"
import { FetchError, fetchLocalFile, fetchPackageFile, fetchPackageJson, integrityOf } from "./fetch"
import { AbstractionManifest, Manifest, ModuleKind, parseManifest, WorkletManifest } from "./manifest"
import { prelude, processorName } from "./prelude"
import { invalidModule, isLocal } from "./spec"

// What a patch records about an imported module: enough to fetch exactly the
// same code again and check it is
export type ModuleRef = {
  package: string,
  version: string,
  kind: ModuleKind,
  // of the main file, see integrityOf
  integrity: string,
}

// the modules a patch imports, by the alias they're used with
export type Imports = Record<string, ModuleRef>

export type LoadedModule =
  | { ref: ModuleRef, manifest: AbstractionManifest, body: AbstractionBody }
  | { ref: ModuleRef, manifest: WorkletManifest, url: string, processor: string }

export const keyOf = (ref: { package: string, version: string }) => `${ref.package}@${ref.version}`

export class IntegrityError extends Error {}

type Fetched = { manifest: Manifest, source: string, version: string, integrity: string }

async function fetchPublished(pkg: string, spec: string): Promise<Fetched> {
  const packageJson = await fetchPackageJson(pkg, spec)
  const version = String(packageJson.version)
  const manifest = parseManifest(packageJson.cecile)
  const source = await fetchPackageFile(pkg, version, manifest.main)
  return { manifest, source, version, integrity: await integrityOf(source) }
}

// A local module has no immutable versions: its code is told apart by its
// hash, so each change is a new `package@version` with its own processor name
// (a name can only be registered once per AudioContext)
async function fetchLocal(base: string): Promise<Fetched> {
  let packageJson: Record<string, unknown>
  try {
    packageJson = JSON.parse(await fetchLocalFile(base, 'package.json'))
  } catch (e) {
    throw e instanceof FetchError ? e : new FetchError(`${base}/package.json isn't valid JSON`)
  }
  const manifest = parseManifest(packageJson.cecile)
  const source = await fetchLocalFile(base, manifest.main)
  const integrity = await integrityOf(source)
  const hash = integrity.slice('sha256-'.length).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)
  return { manifest, source, version: `${String(packageJson.version ?? '0.0.0')}-local.${hash}`, integrity }
}

const BLOCKED_KEY = 'cecile:blocked-modules'

const readBlocked = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(BLOCKED_KEY) ?? '{}')
  } catch {
    return {}
  }
}

// Modules fetched this session, by `package@version`, plus the ones the user
// (or the crash detection) blocked. A plain object rather than React state:
// the language needs synchronous access, and React subscribes through
// `subscribe`/`version` (see useModules).
class Registry {
  private loaded = new Map<string, LoadedModule>()
  private inflight = new Map<string, Promise<LoadedModule>>()
  private failed = new Map<string, string>()
  private blocked = readBlocked()
  private listeners = new Set<() => void>()
  // bumped on every change, as a snapshot for useSyncExternalStore
  public version = 0

  private changed() {
    this.version++
    this.listeners.forEach(l => l())
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  // `spec` is an exact version or a dist-tag; `integrity`, when given, must
  // match what's fetched (a patch loading the modules it was saved with)
  load(pkg: string, spec = 'latest', integrity?: string): Promise<LoadedModule> {
    // whatever asks (a patch file, mostly), only what #import would fetch
    const invalid = invalidModule(pkg, spec)
    if (invalid !== undefined) {
      this.failed.set(`${pkg}@${spec}`, invalid)
      this.changed()
      return Promise.reject(new FetchError(invalid))
    }

    const known = this.loaded.get(`${pkg}@${spec}`)
    if (known) return Promise.resolve(this.check(known, `${pkg}@${spec}`, integrity))

    const key = `${pkg}@${spec}`
    let promise = this.inflight.get(key)
    if (promise == null) {
      promise = this.fetch(pkg, spec).finally(() => this.inflight.delete(key))
      this.inflight.set(key, promise)
    }
    return promise.then(m => this.check(m, `${pkg}@${spec}`, integrity))
  }

  // `key` is what the patch asked for, so `problem` finds the failure
  private check(module: LoadedModule, key: string, integrity: string | undefined): LoadedModule {
    if (integrity !== undefined && module.ref.integrity !== integrity) {
      const message = isLocal(module.ref.package)
        ? `${module.ref.package} serves different code than this patch was saved with: import it again to use it`
        : `${keyOf(module.ref)} isn't the code this patch was saved with (integrity mismatch)`
      this.failed.set(key, message)
      this.changed()
      throw new IntegrityError(message)
    }
    return module
  }

  private async fetch(pkg: string, spec: string): Promise<LoadedModule> {
    try {
      const { manifest, source, version, integrity } = isLocal(pkg)
        ? await fetchLocal(pkg)
        : await fetchPublished(pkg, spec)
      const existing = this.loaded.get(`${pkg}@${version}`)
      if (existing) return existing

      const ref: ModuleRef = { package: pkg, version, kind: manifest.kind, integrity }

      const module: LoadedModule = manifest.kind == 'abstraction'
        ? { ref, manifest, body: parseAbstraction(source) }
        : {
          ref, manifest,
          processor: processorName(keyOf(ref), manifest),
          url: URL.createObjectURL(new Blob(
            [prelude(keyOf(ref), manifest) + '\n' + source],
            { type: 'text/javascript' },
          )),
        }

      this.loaded.set(keyOf(ref), module)
      this.failed.delete(keyOf(ref))
      this.changed()
      return module
    } catch (e) {
      // only exact versions have a status: a patch's modules always do
      this.failed.set(`${pkg}@${spec}`, e instanceof Error ? e.message : String(e))
      this.changed()
      throw e
    }
  }

  get(ref: ModuleRef): LoadedModule | undefined {
    return this.loaded.get(keyOf(ref))
  }

  // what keeps a module from running, if anything
  problem(ref: ModuleRef): string | undefined {
    const key = keyOf(ref)
    if (key in this.blocked) return `blocked: ${this.blocked[key]}`
    if (this.failed.has(key)) return this.failed.get(key)
    if (!this.loaded.has(key)) return this.inflight.has(key) ? 'loading' : 'not loaded'
    return undefined
  }

  isBlocked = (ref: ModuleRef) => keyOf(ref) in this.blocked

  blockedModules = (): Record<string, string> => ({ ...this.blocked })

  block(key: string, reason: string) {
    this.setBlocked({ ...this.blocked, [key]: reason })
  }

  unblock(key: string) {
    const { [key]: _, ...rest } = this.blocked
    this.setBlocked(rest)
  }

  private setBlocked(blocked: Record<string, string>) {
    this.blocked = blocked
    try {
      localStorage.setItem(BLOCKED_KEY, JSON.stringify(blocked))
    } catch {
      // the block still holds for this session
    }
    this.changed()
  }
}

export const registry = new Registry()

// loads what a patch imports; failures are recorded (see `problem`), so the
// patch still opens, with placeholders for what's missing
export async function loadImports(imports: Imports): Promise<string[]> {
  const results = await Promise.allSettled(
    Object.values(imports).map(ref => registry.load(ref.package, ref.version, ref.integrity)))
  return results.flatMap(r => r.status == 'rejected' ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : [])
}
