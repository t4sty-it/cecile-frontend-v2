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
      links?: { repository?: string },
    },
    downloads?: { weekly?: number },
  }[]
}

// most downloaded first
export async function searchModules(query: string): Promise<CatalogEntry[]> {
  const text = [`keywords:${KEYWORD}`, query.trim()].filter(Boolean).join(' ')
  const result = await getJson(`${REGISTRY}/-/v1/search?text=${encodeURIComponent(text)}&size=100`) as SearchResult
  return result.objects
    .map(({ package: p, downloads }) => ({
      name: p.name,
      version: p.version,
      description: p.description,
      publisher: p.publisher?.username,
      weeklyDownloads: downloads?.weekly,
      repository: p.links?.repository,
      date: p.date,
    }))
    .toSorted((a, b) => (b.weeklyDownloads ?? 0) - (a.weeklyDownloads ?? 0))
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

// GitHub allows 60 unauthenticated requests an hour: stars are kept for a day
const STARS_KEY = 'cecile:stars'
const STARS_TTL = 24 * 60 * 60 * 1000

type StarsCache = Record<string, { stars: number, at: number }>

const readStars = (): StarsCache => {
  try {
    return JSON.parse(localStorage.getItem(STARS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

// undefined when the repository isn't on GitHub, or GitHub won't say
export async function fetchStars(repository: string | undefined): Promise<number | undefined> {
  const match = repository && repositoryUrl(repository)?.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)/)
  if (!match) return undefined
  const key = `${match[1]}/${match[2]}`.toLowerCase()

  const cached = readStars()[key]
  if (cached && Date.now() - cached.at < STARS_TTL) return cached.stars

  try {
    const res = await fetch(`https://api.github.com/repos/${key}`)
    if (!res.ok) return cached?.stars
    const stars = (await res.json()).stargazers_count
    if (typeof stars != 'number') return cached?.stars
    try {
      localStorage.setItem(STARS_KEY, JSON.stringify({ ...readStars(), [key]: { stars, at: Date.now() } }))
    } catch {
      // uncached then
    }
    return stars
  } catch {
    return cached?.stars
  }
}

// relative urls in the README being rendered resolve against this, the
// package's files: they'd point into Cécile otherwise
let readmeBase: string | undefined

// a README is written by anyone: sanitized, and its links open elsewhere so
// following one never loses the patch. Images still load from anywhere
// (badges), but tell their host nothing of the page
DOMPurify.addHook('afterSanitizeAttributes', node => {
  for (const attr of ['href', 'src']) {
    const value = node.getAttribute(attr)
    if (value && readmeBase && !/^[a-z][a-z0-9+.-]*:|^#|^\/\//i.test(value))
      node.setAttribute(attr, new URL(value, readmeBase).href)
  }
  if (node.tagName == 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
  if (node.tagName == 'IMG') node.setAttribute('referrerpolicy', 'no-referrer')
})

export function renderReadme(markdown: string, pkg: string, version: string): string {
  readmeBase = `https://cdn.jsdelivr.net/npm/${pkg}@${version}/`
  try {
    return DOMPurify.sanitize(marked.parse(markdown, { async: false }), {
      // no styles, or a README could draw over the whole page (position:
      // fixed) and pass for Cécile; no forms either, for the same reason
      FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
      FORBID_ATTR: ['style'],
    })
  } finally {
    readmeBase = undefined
  }
}
