import { allowedOrigin, exchange } from './exchange.ts'

// The Scaleway Serverless Function (Node runtime) wrapping exchange: bundled
// to dist/handler.js by `bun run build:oauth`, deployed by
// infra/github-oauth. Configured by env vars: GITHUB_CLIENT_ID,
// GITHUB_CLIENT_SECRET (a secret one) and ALLOWED_ORIGINS, comma-separated.

type Event = {
  httpMethod: string,
  headers?: Record<string, string | undefined>,
  body?: string,
  isBase64Encoded?: boolean,
}

type Reply = { statusCode: number, headers: Record<string, string>, body: string }

export async function handle(event: Event): Promise<Reply> {
  // header names may arrive in any case
  const headers = Object.fromEntries(Object.entries(event.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
  const origin = allowedOrigin(headers.origin, process.env.ALLOWED_ORIGINS ?? '')
  const cors: Record<string, string> = origin === undefined ? {} : {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
  const reply = (statusCode: number, body: unknown): Reply =>
    ({ statusCode, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) })

  if (event.httpMethod == 'OPTIONS') return { statusCode: 204, headers: cors, body: '' }
  if (event.httpMethod != 'POST') return reply(405, { error: 'POST only' })
  // the token would reach a page that isn't Cécile's
  if (origin === undefined) return reply(403, { error: 'Origin not allowed' })

  const body = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString() : event.body ?? ''
  const { status, body: result } = await exchange(body, {
    clientId: process.env.GITHUB_CLIENT_ID ?? '',
    clientSecret: process.env.GITHUB_CLIENT_SECRET ?? '',
  })
  return reply(status, result)
}
