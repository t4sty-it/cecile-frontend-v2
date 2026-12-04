import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { FetchError } from './fetch'
import { Manifest, parseManifest } from './manifest'

// The libraries page: npm is the catalog (packages with the `cecile-module`
// keyword), its download counts and GitHub's stars are the ratings.

export const KEYWORD = 'cecile-module'

const REGISTRY = 'https://registry.npmjs.org'

export type CatalogEntry = {
  name: string,
  version: string,
  description?: string,
  publisher?: string,
  keywords?: string[],
  weeklyDownloads?: number,
  repository?: string,
  date?: string,
}

const getJson = async (url: string): Promise<unknown> => {
  let res: Response
  try {
    res = await fetch(url)
  } catch (e) {
    throw new FetchError(`Couldn't reach ${new URL(url).host}: ${e instanceof Error ? e.message : e}`)
  }
  if (!res.ok) throw new FetchError(`${new URL(url).host} answered ${res.status}`)
  return res.json()
}

type SearchResult = {
  objects: {
    package: {
      name: string, version: string, description?: string, date?: string,
      publisher?: { username?: string },
      keywords?: string[],
      links?: { repository?: string },
    },
    downloads?: { weekly?: number },
  }[]
}

// Every published module, most downloaded first. npm's search ignores free
// text next to a `keywords:` qualifier, so filtering is filterModules' job.
// One page of 250 (npm's max): past that many modules, page with `from=`.
export async function searchModules(): Promise<CatalogEntry[]> {
  const text = `keywords:${KEYWORD}`
  const result = await getJson(`${REGISTRY}/-/v1/search?text=${encodeURIComponent(text)}&size=250`) as SearchResult
  return result.objects
    .map(({ package: p, downloads }) => ({
      name: p.name,
      version: p.version,
      description: p.description,
      publisher: p.publisher?.username,
      keywords: p.keywords,
      weeklyDownloads: downloads?.weekly,
      repository: p.links?.repository,
      date: p.date,
    }))
    .toSorted((a, b) => (b.weeklyDownloads ?? 0) - (a.weeklyDownloads ?? 0))
}

// the entries whose name, description, publisher or keywords contain every word of
// the query, case-insensitively
export function filterModules(entries: CatalogEntry[], query: string): CatalogEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length == 0) return entries
  return entries.filter(e => {
    const text = [e.name, e.description, e.publisher, ...(e.keywords ?? [])].filter(Boolean).join(' ').toLowerCase()
    return words.every(w => text.includes(w))
  })
}

export type ModuleDetails = {
  name: string,
  version: string,
  description?: string,
  readme?: string,
  repository?: string,
  // or why the latest version isn't a usable module
  manifest: Manifest | { error: string },
}

type Packument = {
  name: string,
  'dist-tags'?: { latest?: string },
  versions?: Record<string, { description?: string, cecile?: unknown }>,
  readme?: string,
  repository?: { url?: string } | string,
}

// the latest version of a package, from its registry document
export async function fetchDetails(name: string): Promise<ModuleDetails> {
  const doc = await getJson(`${REGISTRY}/${name.replace('/', '%2f')}`) as Packument
  const version = doc['dist-tags']?.latest ?? ''
  const latest = doc.versions?.[version]
  let manifest: ModuleDetails['manifest']
  try {
    manifest = parseManifest(latest?.cecile)
  } catch (e) {
    manifest = { error: e instanceof Error ? e.message : String(e) }
  }
  const repo = typeof doc.repository == 'string' ? doc.repository : doc.repository?.url
  return {
    name: doc.name,
    version,
    description: latest?.description,
    readme: doc.readme,
    repository: repo && repositoryUrl(repo),
    manifest,
  }
}

// `git+https://github.com/a/b.git`, `github:a/b`... as a browsable url
function repositoryUrl(repo: string): string | undefined {
  const gh = repo.match(/^(?:github:)?([\w.-]+)\/([\w.-]+)$/)
  if (gh) return `https://github.com/${gh[1]}/${gh[2]}`
  const url = repo.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git$/, '')
  return url.startsWith('https://') ? url : undefined
}

// GitHub allows 60 unauthenticated requests an hour: answers are kept for a
// day, a missing repository's too (stars: null), and once GitHub says the
// limit is hit nothing is asked until the reset it names
const STARS_KEY = 'cecile:stars'
const STARS_TTL = 24 * 60 * 60 * 1000
const LIMITED_KEY = 'cecile:stars:limited-until'

type StarsCache = Record<string, { stars: number | null, at: number }>

const readStars = (): StarsCache => {
  try {
    return JSON.parse(localStorage.getItem(STARS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

const writeStars = (key: string, stars: number | null) => {
  try {
    localStorage.setItem(STARS_KEY, JSON.stringify({ ...readStars(), [key]: { stars, at: Date.now() } }))
  } catch {
    // uncached then
  }
}

const limitedUntil = (): number => {
  try {
    return Number(localStorage.getItem(LIMITED_KEY)) || 0
  } catch {
    return 0
  }
}

// `x-ratelimit-reset` is in seconds; an hour when GitHub doesn't say
const markLimited = (res: Response) => {
  const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000 || Date.now() + 60 * 60 * 1000
  try {
    localStorage.setItem(LIMITED_KEY, String(reset))
  } catch {
    // asked again next time then
  }
}

// undefined when the repository isn't on GitHub, or GitHub won't say
export async function fetchStars(repository: string | undefined): Promise<number | undefined> {
  const match = repository && repositoryUrl(repository)?.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)/)
  if (!match) return undefined
  const key = `${match[1]}/${match[2]}`.toLowerCase()

  const cached = readStars()[key]
  const stale = cached?.stars ?? undefined
  if (cached && Date.now() - cached.at < STARS_TTL) return stale
  if (Date.now() < limitedUntil()) return stale

  try {
    const res = await fetch(`https://api.github.com/repos/${key}`)
    if (res.status == 429 || res.status == 403 && res.headers.get('x-ratelimit-remaining') == '0') {
      markLimited(res)
      return stale
    }
    if (res.status == 404) {
      writeStars(key, null)
      return undefined
    }
    if (!res.ok) return stale
    const stars = (await res.json()).stargazers_count
    if (typeof stars != 'number') return stale
    writeStars(key, stars)
    return stars
  } catch {
    return stale
  }
}

// A README is written by anyone: sanitized, and its links open elsewhere so
// following one never loses the patch. Images still load from anywhere
// (badges), but tell their host nothing of the page. Relative urls resolve
// against the package's files: they'd point into Cécile otherwise.
export function renderReadme(markdown: string, pkg: string, version: string): string {
  const base = `https://cdn.jsdelivr.net/npm/${pkg}@${version}/`
  // an instance of its own, so the hook (and its base) affects nothing else
  const purify = DOMPurify(window)
  purify.addHook('afterSanitizeAttributes', node => {
    for (const attr of ['href', 'src']) {
      const value = node.getAttribute(attr)
      if (value && !/^[a-z][a-z0-9+.-]*:|^#|^\/\//i.test(value))
        node.setAttribute(attr, new URL(value, base).href)
    }
    if (node.tagName == 'A') {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer')
    }
    if (node.tagName == 'IMG') node.setAttribute('referrerpolicy', 'no-referrer')
  })
  return purify.sanitize(marked.parse(markdown, { async: false }), {
    // no styles, or a README could draw over the whole page (position:
    // fixed) and pass for Cécile; no forms either, for the same reason
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
    FORBID_ATTR: ['style'],
  })
}
