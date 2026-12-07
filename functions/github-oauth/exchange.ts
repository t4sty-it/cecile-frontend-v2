// The one step of GitHub's OAuth web flow a static site can't take: trading
// the code GitHub hands back for a token takes the app's client secret, which
// has to stay on a server. Run by the Scaleway function (handler.ts) and, in
// development, by the Vite dev server (plugins/githubOAuth.ts).

export type ExchangeConfig = { clientId: string, clientSecret: string }

// what the endpoint answers: `{ token }`, or `{ error }` with a status
export type ExchangeResult = { status: number, body: { token: string } | { error: string } }

const fail = (status: number, error: string): ExchangeResult => ({ status, body: { error } })

// `body` is the request's, unparsed: `{ "code": "..." }`
export async function exchange(body: string, config: ExchangeConfig, fetchFn: typeof fetch = fetch): Promise<ExchangeResult> {
  if (!config.clientId || !config.clientSecret) return fail(500, 'The GitHub sign-in isn\'t configured on the server')

  let code: unknown
  try {
    code = JSON.parse(body)?.code
  } catch {
    return fail(400, 'The request isn\'t JSON')
  }
  // GitHub's codes are 20 hex characters today; anything wild isn't forwarded
  if (typeof code != 'string' || !/^[\w-]{1,100}$/.test(code)) return fail(400, 'Missing or invalid code')

  let res: Response
  try {
    res = await fetchFn('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code }),
    })
  } catch {
    return fail(502, 'Couldn\'t reach GitHub')
  }
  if (!res.ok) return fail(502, `GitHub answered ${res.status}`)

  // GitHub answers 200 even when the code is refused, with an `error`
  const data = await res.json().catch(() => ({})) as Record<string, unknown>
  if (typeof data.access_token == 'string') return { status: 200, body: { token: data.access_token } }
  const reason = typeof data.error_description == 'string' ? data.error_description : 'GitHub refused the code'
  return fail(400, reason)
}

// the origin to answer CORS with: the request's, when it's allowed
export function allowedOrigin(origin: string | undefined, allowed: string): string | undefined {
  const origins = allowed.split(',').map(o => o.trim()).filter(Boolean)
  return origin !== undefined && origins.includes(origin) ? origin : undefined
}
