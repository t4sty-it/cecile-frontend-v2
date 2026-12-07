import { afterEach, describe, expect, test } from "bun:test"
import { allowedOrigin, exchange } from "./exchange"
import { handle } from "./handler"

const config = { clientId: 'id', clientSecret: 'secret' }

const github = (body: unknown, status = 200) => {
  const calls: unknown[] = []
  const fetchFn = (async (_url: string, init?: RequestInit) => {
    calls.push(JSON.parse(String(init?.body)))
    return new Response(JSON.stringify(body), { status })
  }) as typeof fetch
  return { calls, fetchFn }
}

describe('exchange', () => {
  test('trades the code for a token', async () => {
    const { calls, fetchFn } = github({ access_token: 'gho_x', scope: 'public_repo' })
    expect(await exchange('{"code":"abc123"}', config, fetchFn)).toEqual({ status: 200, body: { token: 'gho_x' } })
    expect(calls).toEqual([{ client_id: 'id', client_secret: 'secret', code: 'abc123' }])
  })

  test('passes on GitHub\'s refusal', async () => {
    const { fetchFn } = github({ error: 'bad_verification_code', error_description: 'The code is incorrect or expired.' })
    expect(await exchange('{"code":"abc"}', config, fetchFn)).toEqual({ status: 400, body: { error: 'The code is incorrect or expired.' } })
  })

  test('forwards no bad request', async () => {
    const { calls, fetchFn } = github({})
    for (const body of ['', 'nope', '{}', '{"code":1}', '{"code":"a b"}'])
      expect((await exchange(body, config, fetchFn)).status).toBe(400)
    expect(calls).toEqual([])
  })

  test('says when it isn\'t configured', async () => {
    const { fetchFn } = github({})
    expect((await exchange('{"code":"a"}', { clientId: 'id', clientSecret: '' }, fetchFn)).status).toBe(500)
  })
})

describe('allowedOrigin', () => {
  test('matches exactly one of the listed origins', () => {
    const allowed = 'https://cecile.t4sty.it, http://localhost:5173'
    expect(allowedOrigin('https://cecile.t4sty.it', allowed)).toBe('https://cecile.t4sty.it')
    expect(allowedOrigin('http://localhost:5173', allowed)).toBe('http://localhost:5173')
    expect(allowedOrigin('https://evil.test', allowed)).toBeUndefined()
    expect(allowedOrigin('https://cecile.t4sty.it.evil.test', allowed)).toBeUndefined()
    expect(allowedOrigin(undefined, allowed)).toBeUndefined()
    expect(allowedOrigin('', '')).toBeUndefined()
  })
})

describe('handle', () => {
  const env = { ...process.env }
  afterEach(() => { process.env = env })

  test('answers preflights and refuses other origins', async () => {
    process.env.ALLOWED_ORIGINS = 'https://cecile.t4sty.it'
    const preflight = await handle({ httpMethod: 'OPTIONS', headers: { Origin: 'https://cecile.t4sty.it' } })
    expect(preflight.statusCode).toBe(204)
    expect(preflight.headers['Access-Control-Allow-Origin']).toBe('https://cecile.t4sty.it')

    const other = await handle({ httpMethod: 'POST', headers: { origin: 'https://evil.test' }, body: '{"code":"a"}' })
    expect(other.statusCode).toBe(403)
    expect(other.headers['Access-Control-Allow-Origin']).toBeUndefined()
  })
})
