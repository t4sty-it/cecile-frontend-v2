// Network access for modules: npm's registry resolves versions and serves the
// manifests, jsDelivr (or unpkg, as a fallback) serves the files. Both send
// `Access-Control-Allow-Origin: *`.

export class FetchError extends Error {}
class MissingFileError extends FetchError {}

const REGISTRY = 'https://registry.npmjs.org'

const CDNS = [
  (pkg: string, version: string, path: string) => `https://cdn.jsdelivr.net/npm/${pkg}@${version}/${path}`,
  (pkg: string, version: string, path: string) => `https://unpkg.com/${pkg}@${version}/${path}`,
]

// a scoped name's slash must be encoded in registry urls
const registryName = (pkg: string) => pkg.replace('/', '%2f')

const isExactVersion = (v: string) => /^\d+\.\d+\.\d+/.test(v)

// npm versions are immutable, so anything fetched for an exact version is
// kept forever: patches using a module keep loading offline
const CACHE_NAME = 'cecile-modules'

async function cachedFetch(url: string, immutable: boolean): Promise<Response> {
  let cache: Cache | undefined
  try {
    cache = immutable ? await caches.open(CACHE_NAME) : undefined
    const hit = await cache?.match(url)
    if (hit) return hit
  } catch {
    // no Cache API (insecure context, blocked storage): just fetch
  }

  let res: Response
  try {
    res = await fetch(url)
  } catch (e) {
    throw new FetchError(`Couldn't reach ${new URL(url).host}: ${e instanceof Error ? e.message : e}`)
  }
  if (res.ok && cache) await cache.put(url, res.clone()).catch(() => {})
  return res
}

// the package.json of one version; `spec` is an exact version or a dist-tag
export async function fetchPackageJson(pkg: string, spec: string): Promise<Record<string, unknown>> {
  const res = await cachedFetch(`${REGISTRY}/${registryName(pkg)}/${encodeURIComponent(spec)}`, isExactVersion(spec))
  if (res.status == 404) throw new FetchError(`No version "${spec}" of ${pkg} on npm`)
  if (!res.ok) throw new FetchError(`npm answered ${res.status} for ${pkg}@${spec}`)
  return res.json()
}

// a file of an exact version, as text
export async function fetchPackageFile(pkg: string, version: string, path: string): Promise<string> {
  let lastError: unknown
  for (const cdn of CDNS) {
    try {
      const res = await cachedFetch(cdn(pkg, version, path), true)
      if (res.status == 404) throw new MissingFileError(`${pkg}@${version} has no file ${path}`)
      if (!res.ok) throw new FetchError(`${new URL(res.url || cdn(pkg, version, path)).host} answered ${res.status}`)
      return await res.text()
    } catch (e) {
      // a missing file is missing everywhere
      if (e instanceof MissingFileError) throw e
      lastError = e
    }
  }
  throw lastError instanceof FetchError ? lastError : new FetchError(String(lastError))
}

// a file of a local module (see isLocal), never cached: it changes as its
// author works on it
export async function fetchLocalFile(base: string, path: string): Promise<string> {
  const url = `${base}/${path}`
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-store' })
  } catch (e) {
    throw new FetchError(`Couldn't reach ${url}, is the module's dev server running? (${e instanceof Error ? e.message : e})`)
  }
  if (res.status == 404) throw new MissingFileError(`${base} has no file ${path}`)
  if (!res.ok) throw new FetchError(`${base} answered ${res.status} for ${path}`)
  return res.text()
}

// `sha256-<base64>`, the format of Subresource Integrity
export async function integrityOf(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return 'sha256-' + btoa(String.fromCharCode(...new Uint8Array(digest)))
}
