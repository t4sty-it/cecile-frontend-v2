import { beforeEach, describe, expect, test } from 'bun:test'
import { CatalogEntry, fetchStars, filterModules } from './catalog'

const entries: CatalogEntry[] = [
  { name: '@t4sty/cecile-euclid', version: '1.0.0', description: 'Euclidean rhythm generator', publisher: 't4sty', keywords: ['cecile-module', 'sequencer'] },
  { name: '@t4sty/cecile-bernoulli', version: '1.0.0', description: 'Random gate', publisher: 't4sty' },
  { name: 'create-cecile-module', version: '1.0.0' },
]

describe('filterModules', () => {
  test('an empty query keeps everything', () => {
    expect(filterModules(entries, '  ')).toEqual(entries)
  })

  test('matches name, description and publisher, case-insensitively', () => {
    expect(filterModules(entries, 'EUCLID').map(e => e.name)).toEqual(['@t4sty/cecile-euclid'])
    expect(filterModules(entries, 'gate').map(e => e.name)).toEqual(['@t4sty/cecile-bernoulli'])
    expect(filterModules(entries, 't4sty')).toHaveLength(2)
  })

  test('matches keywords too', () => {
    expect(filterModules(entries, 'sequencer').map(e => e.name)).toEqual(['@t4sty/cecile-euclid'])
  })

  test('every word must match', () => {
    expect(filterModules(entries, 'random rhythm')).toEqual([])
    expect(filterModules(entries, 'random gate').map(e => e.name)).toEqual(['@t4sty/cecile-bernoulli'])
  })
})

// a Map-backed stand-in for the browser's localStorage
const items = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => items.get(k) ?? null,
  setItem: (k: string, v: string) => { items.set(k, v) },
  removeItem: (k: string) => { items.delete(k) },
  clear: () => items.clear(),
  key: (i: number) => [...items.keys()][i] ?? null,
  get length() { return items.size },
} as Storage

// GitHub, answering each request with the next response and counting them
let responses: Response[] = []
let requests = 0
globalThis.fetch = (async () => {
  requests++
  const res = responses.shift()
  if (!res) throw new Error('unexpected request')
  return res
}) as unknown as typeof fetch

const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init)
const REPO = 'git+https://github.com/t4sty-it/cecile-euclid.git'

describe('fetchStars', () => {
  beforeEach(() => {
    items.clear()
    responses = []
    requests = 0
  })

  test('asks GitHub once a day', async () => {
    responses = [json({ stargazers_count: 12 })]
    expect(await fetchStars(REPO)).toBe(12)
    expect(await fetchStars(REPO)).toBe(12)
    expect(requests).toBe(1)
  })

  test('remembers a missing repository', async () => {
    responses = [new Response(null, { status: 404 })]
    expect(await fetchStars(REPO)).toBeUndefined()
    expect(await fetchStars(REPO)).toBeUndefined()
    expect(requests).toBe(1)
  })

  test('asks nothing more until the rate limit resets', async () => {
    const reset = Math.floor(Date.now() / 1000) + 600
    responses = [new Response(null, {
      status: 403,
      headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) },
    })]
    expect(await fetchStars(REPO)).toBeUndefined()
    expect(await fetchStars('github:t4sty-it/cecile-bernoulli')).toBeUndefined()
    expect(requests).toBe(1)
  })

  test('another 403 is not the rate limit', async () => {
    responses = [new Response(null, { status: 403 }), json({ stargazers_count: 3 })]
    expect(await fetchStars(REPO)).toBeUndefined()
    expect(await fetchStars(REPO)).toBe(3)
  })

  test('repositories off GitHub ask nothing', async () => {
    expect(await fetchStars('https://gitlab.com/a/b')).toBeUndefined()
    expect(requests).toBe(0)
  })
})
