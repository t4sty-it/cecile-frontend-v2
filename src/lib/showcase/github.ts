import { fromSaved, Patch, PatchError, SavedPatch } from "@/lib/patch"
import { isLocal } from "@/lib/modules/spec"
import { isRepoName, SharedRef } from "./ref"

// The showcase on GitHub: a shared patch is a public repository with the
// `cecile-patch` topic and the patch in `patch.cecile.json` at its root.
// Listing (topic search, sorted by stars) and reading (raw files) need no
// account; publishing needs a token with the `public_repo` scope, from
// signing in (oauth.ts) and kept in this browser.

export const TOPIC = 'cecile-patch'
export const PATCH_FILE = 'patch.cecile.json'

const API = 'https://api.github.com'
const RAW = 'https://raw.githubusercontent.com'

// the token is expired or revoked: signing in again gets a new one
export class TokenError extends PatchError {}

const TOKEN_KEY = 'cecile:github-token'

export const readToken = (): string | null => {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export const storeToken = (token: string) => {
  try {
    localStorage.setItem(TOKEN_KEY, token)
  } catch {
    // asked again next time then
  }
}

export const forgetToken = () => {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    // nothing to forget then
  }
}

// a repository name for a patch name: `My Bass!` → `my-bass`
export function suggestRepoName(patchName: string): string {
  const name = patchName.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 100)
  return isRepoName(name) ? name : 'cecile-patch'
}

// UTF-8, as the contents API wants; chunked, a long spread overflows the stack
export function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

async function request(url: string, init: RequestInit = {}, token?: string | null): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (init.body) headers['Content-Type'] = 'application/json'
  try {
    return await fetch(url, { ...init, headers })
  } catch (e) {
    throw new PatchError(`Couldn't reach GitHub: ${e instanceof Error ? e.message : e}`)
  }
}

// GitHub's own explanation, which says what's wrong better than the status
async function failure(res: Response, what: string): Promise<PatchError> {
  if ((res.status == 403 || res.status == 429) && res.headers.get('x-ratelimit-remaining') == '0') {
    const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000
    const when = reset ? ` after ${new Date(reset).toLocaleTimeString()}` : ' later'
    return new PatchError(`GitHub's rate limit is reached: try again${when}`)
  }
  if (res.status == 401) return new TokenError('GitHub rejected the sign-in: it may have expired or been revoked')
  let message = ''
  try {
    const body = await res.json()
    if (typeof body?.message == 'string') message = `: ${body.message}`
  } catch {
    // no explanation then
  }
  return new PatchError(`${what} failed (${res.status})${message}`)
}

async function json(res: Response, what: string): Promise<Record<string, unknown>> {
  if (!res.ok) throw await failure(res, what)
  return await res.json()
}

export type ShowcaseEntry = {
  owner: string,
  repo: string,
  description?: string,
  stars: number,
  updatedAt?: string,
}

type SearchResult = {
  items: {
    name: string,
    owner: { login: string },
    description: string | null,
    stargazers_count: number,
    pushed_at?: string,
  }[]
}

// The shared patches, most starred first: one page of 100, GitHub's max.
// Unauthenticated, search allows 10 requests a minute; the token, when
// there's one, raises that. A rejected token is forgotten and the search
// retried without it: listing needs no account.
export async function searchShowcase(token = readToken()): Promise<ShowcaseEntry[]> {
  const q = encodeURIComponent(`topic:${TOPIC}`)
  const url = `${API}/search/repositories?q=${q}&sort=stars&order=desc&per_page=100`
  let res = await request(url, {}, token)
  if (res.status == 401 && token) {
    forgetToken()
    res = await request(url)
  }
  const { items } = await json(res, 'Searching GitHub') as SearchResult
  return items.map(item => ({
    owner: item.owner.login,
    repo: item.name,
    description: item.description ?? undefined,
    stars: item.stargazers_count,
    updatedAt: item.pushed_at,
  }))
}

// the entries whose owner, name or description contain every word of the query
export function filterShowcase(entries: ShowcaseEntry[], query: string): ShowcaseEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return entries.filter(e => {
    const text = `${e.owner}/${e.repo} ${e.description ?? ''}`.toLowerCase()
    return words.every(w => text.includes(w))
  })
}

// The patch at the tip of the default branch. Raw files have no rate limit,
// but are cached for a few minutes: a patch just published may lag.
export async function fetchShared({ owner, repo }: SharedRef): Promise<Patch> {
  let res: Response
  try {
    res = await fetch(`${RAW}/${owner}/${repo}/HEAD/${PATCH_FILE}`)
  } catch (e) {
    throw new PatchError(`Couldn't reach GitHub: ${e instanceof Error ? e.message : e}`)
  }
  if (res.status == 404) throw new PatchError(`${owner}/${repo} doesn't exist, isn't public or has no ${PATCH_FILE}`)
  if (!res.ok) throw new PatchError(`GitHub answered ${res.status} for ${owner}/${repo}`)
  let data: unknown
  try {
    data = JSON.parse(await res.text())
  } catch {
    throw new PatchError(`${owner}/${repo}'s ${PATCH_FILE} isn't valid JSON`)
  }
  return fromSaved(data)
}

// Publishes a patch to the token owner's repository `repo`: created (public,
// with the topic) when missing, its patch file replaced when it's already a
// Cécile patch. Any other existing repository is left alone.
export async function publish(token: string, repo: string, patch: SavedPatch, homepage: (ref: SharedRef) => string): Promise<SharedRef> {
  if (!isRepoName(repo)) throw new PatchError(`${repo} isn't a valid repository name`)
  const local = Object.values(patch.modules).find(ref => isLocal(ref.package))
  if (local) throw new PatchError(`${local.package} is served from this computer, so nobody else can load it: publish it to npm first`)

  const user = await json(await request(`${API}/user`, {}, token), 'Reading your GitHub account')
  const owner = String(user.login)
  const ref: SharedRef = { provider: 'github', owner, repo }
  const repoPath = `${API}/repos/${owner}/${repo}`

  const existing = await request(repoPath, {}, token)
  if (existing.status == 404) {
    const created = await request(`${API}/user/repos`, {
      method: 'POST',
      body: JSON.stringify({ name: repo, description: 'A Cécile patch', homepage: homepage(ref), has_wiki: false }),
    }, token)
    if (created.status == 403 || created.status == 404)
      throw new TokenError('GitHub didn\'t let Cécile create the repository: sign in again and grant access to public repositories')
    await json(created, `Creating ${owner}/${repo}`)
    await json(await request(`${repoPath}/topics`, {
      method: 'PUT',
      body: JSON.stringify({ names: [TOPIC] }),
    }, token), `Tagging ${owner}/${repo}`)
  } else {
    const info = await json(existing, `Reading ${owner}/${repo}`)
    const topics = Array.isArray(info.topics) ? info.topics : []
    if (!topics.includes(TOPIC))
      throw new PatchError(`${owner}/${repo} already exists and isn't a Cécile patch: pick another name`)
    if (info.private) throw new PatchError(`${owner}/${repo} is private: nobody else could load it`)
  }

  // replacing a file takes the hash of the one it replaces
  const current = await request(`${repoPath}/contents/${PATCH_FILE}`, {}, token)
  let sha: string | undefined
  if (current.ok) sha = String((await current.json()).sha)
  else if (current.status != 404) throw await failure(current, `Reading ${owner}/${repo}`)

  await json(await request(`${repoPath}/contents/${PATCH_FILE}`, {
    method: 'PUT',
    body: JSON.stringify({
      message: sha ? 'Update the patch' : 'Add the patch',
      content: toBase64(JSON.stringify(patch, null, 2) + '\n'),
      sha,
    }),
  }, token), `Saving ${PATCH_FILE}`)

  return ref
}
