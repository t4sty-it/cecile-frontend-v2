import { afterEach, describe, expect, test } from "bun:test"
import { emptyPatch, PatchError, toSaved } from "@/lib/patch"
import { fetchShared, publish, searchShowcase, suggestRepoName, toBase64, TokenError } from "./github"

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

type Call = { method: string, url: string, body?: Record<string, unknown> }

// answers requests by `METHOD url-path`, recording them
function mockFetch(routes: Record<string, () => Response>): Call[] {
  const calls: Call[] = []
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const url = new URL(input)
    calls.push({ method, url: url.pathname, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const route = routes[`${method} ${url.pathname}`]
    return route ? route() : new Response('{"message":"Not Found"}', { status: 404 })
  }) as typeof fetch
  return calls
}

const ok = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status })

const thrown = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e
  }
}

const homepage = () => 'https://cecile.test/graph#github:me/bass'

describe('suggestRepoName', () => {
  test('makes a valid repository name', () => {
    expect(suggestRepoName('My Acid Bass!')).toBe('my-acid-bass')
    expect(suggestRepoName('  ')).toBe('cecile-patch')
    expect(suggestRepoName('...')).toBe('cecile-patch')
  })
})

describe('toBase64', () => {
  test('encodes UTF-8', () => {
    expect(new TextDecoder().decode(Uint8Array.from(atob(toBase64('Cécile ♪')), c => c.charCodeAt(0)))).toBe('Cécile ♪')
  })

  test('survives long text', () => {
    expect(atob(toBase64('x'.repeat(200_000))).length).toBe(200_000)
  })
})

describe('fetchShared', () => {
  test('reads and validates the patch file', async () => {
    mockFetch({ 'GET /me/bass/HEAD/patch.cecile.json': ok(toSaved(emptyPatch)) })
    expect(await fetchShared({ provider: 'github', owner: 'me', repo: 'bass' })).toEqual(emptyPatch)
  })

  test('says when there is none', async () => {
    mockFetch({})
    expect(await thrown(fetchShared({ provider: 'github', owner: 'me', repo: 'bass' }))).toBeInstanceOf(PatchError)
  })

  test('rejects what isn\'t a patch', async () => {
    mockFetch({ 'GET /me/bass/HEAD/patch.cecile.json': ok({ version: 99 }) })
    expect(await thrown(fetchShared({ provider: 'github', owner: 'me', repo: 'bass' }))).toBeInstanceOf(PatchError)
  })
})

describe('publish', () => {
  const saved = toSaved(emptyPatch)

  test('creates a tagged repository, then the file', async () => {
    const calls = mockFetch({
      'GET /user': ok({ login: 'me' }),
      'POST /user/repos': ok({}, 201),
      'PUT /repos/me/bass/topics': ok({}),
      'PUT /repos/me/bass/contents/patch.cecile.json': ok({}, 201),
    })
    expect(await publish('t', 'bass', saved, homepage)).toEqual({ provider: 'github', owner: 'me', repo: 'bass' })
    expect(calls.map(c => `${c.method} ${c.url}`)).toEqual([
      'GET /user',
      'GET /repos/me/bass',
      'POST /user/repos',
      'PUT /repos/me/bass/topics',
      'GET /repos/me/bass/contents/patch.cecile.json',
      'PUT /repos/me/bass/contents/patch.cecile.json',
    ])
    expect(calls[2].body).toMatchObject({ name: 'bass', homepage: homepage() })
    expect(calls[3].body).toEqual({ names: ['cecile-patch'] })
    const put = calls[5].body!
    expect(put.sha).toBeUndefined()
    expect(JSON.parse(atob(String(put.content)))).toEqual(saved)
  })

  test('replaces the file of an existing patch repository', async () => {
    const calls = mockFetch({
      'GET /user': ok({ login: 'me' }),
      'GET /repos/me/bass': ok({ topics: ['cecile-patch'], private: false }),
      'GET /repos/me/bass/contents/patch.cecile.json': ok({ sha: 'abc' }),
      'PUT /repos/me/bass/contents/patch.cecile.json': ok({}),
    })
    await publish('t', 'bass', saved, homepage)
    expect(calls.some(c => c.method == 'POST' || c.url.endsWith('/topics'))).toBe(false)
    expect(calls.at(-1)!.body!.sha).toBe('abc')
  })

  test('leaves other repositories alone', async () => {
    const calls = mockFetch({
      'GET /user': ok({ login: 'me' }),
      'GET /repos/me/bass': ok({ topics: ['rust'] }),
    })
    expect(await thrown(publish('t', 'bass', saved, homepage))).toBeInstanceOf(PatchError)
    expect(calls.every(c => c.method == 'GET')).toBe(true)
  })

  test('refuses modules served from this computer', async () => {
    const calls = mockFetch({})
    const local = { ...saved, modules: { dev: { package: 'http://localhost:5173', version: '0.0.0-local.x', kind: 'worklet' as const, integrity: 'x' } } }
    expect(await thrown(publish('t', 'bass', local, homepage))).toBeInstanceOf(PatchError)
    expect(calls).toEqual([])
  })

  test('explains a rejected token', async () => {
    mockFetch({ 'GET /user': ok({ message: 'Bad credentials' }, 401) })
    const e = await thrown(publish('t', 'bass', saved, homepage))
    expect(e).toBeInstanceOf(PatchError)
    expect(e).toBeInstanceOf(TokenError)
  })
})

describe('searchShowcase', () => {
  test('retries without a rejected token', async () => {
    const auths: (string | null)[] = []
    globalThis.fetch = (async (_: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>)?.Authorization ?? null
      auths.push(auth)
      return auth
        ? new Response('{"message":"Bad credentials"}', { status: 401 })
        : new Response(JSON.stringify({ items: [{ name: 'bass', owner: { login: 'me' }, description: null, stargazers_count: 3 }] }))
    }) as typeof fetch
    expect(await searchShowcase('stale')).toEqual([{ owner: 'me', repo: 'bass', description: undefined, stars: 3, updatedAt: undefined }])
    expect(auths).toEqual(['Bearer stale', null])
  })
})
