import { PatchError } from "@/lib/patch"

// Signing in to GitHub, OAuth's web flow in a popup so the editor (and its
// unsaved patch) stays put: GitHub sends the popup back to CALLBACK_PATH,
// which hands the code to this window over a BroadcastChannel (GitHub's
// Cross-Origin-Opener-Policy cuts the popup off from window.opener). The code
// becomes a token at VITE_GITHUB_TOKEN_URL, which holds the client secret:
// functions/github-oauth.

export const CALLBACK_PATH = '/oauth/github'
const CHANNEL = 'cecile:github-oauth'

// what the callback page passes on: GitHub's query, as is
export type CallbackMessage = { state: string | null, code: string | null, error: string | null }

export class SignInCancelled extends PatchError {}

export const readCallback = (search: string): CallbackMessage => {
  const params = new URLSearchParams(search)
  return {
    state: params.get('state'),
    code: params.get('code'),
    error: params.get('error_description') ?? params.get('error'),
  }
}

// run by the callback page
export function sendCallback(message: CallbackMessage) {
  const channel = new BroadcastChannel(CHANNEL)
  channel.postMessage(message)
  channel.close()
}

export function authorizeUrl(clientId: string, origin: string, state: string): string {
  const url = new URL('https://github.com/login/oauth/authorize')
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', origin + CALLBACK_PATH)
  url.searchParams.set('scope', 'public_repo')
  url.searchParams.set('state', state)
  return url.href
}

async function tokenFor(code: string, tokenUrl: string): Promise<string> {
  let res: Response
  try {
    res = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
  } catch (e) {
    throw new PatchError(`Couldn't finish signing in: ${e instanceof Error ? e.message : e}`)
  }
  const body = await res.json().catch(() => ({}))
  if (typeof body?.token == 'string') return body.token
  throw new PatchError(`Couldn't finish signing in: ${typeof body?.error == 'string' ? body.error : `the server answered ${res.status}`}`)
}

// Opens GitHub's sign-in window: call it straight from a click, or the
// browser blocks the popup. `cancel` gives up waiting (the popup can't be
// watched for closing, see above).
export function signIn(): { token: Promise<string>, cancel: () => void } {
  const clientId = import.meta.env.VITE_GITHUB_CLIENT_ID
  const tokenUrl = import.meta.env.VITE_GITHUB_TOKEN_URL
  if (!clientId || !tokenUrl) throw new PatchError('Signing in to GitHub isn\'t set up in this build')

  const state = crypto.randomUUID()
  const popup = window.open(authorizeUrl(clientId, window.location.origin, state), 'cecile-github', 'popup,width=620,height=760')
  if (popup === null) throw new PatchError('The browser blocked GitHub\'s sign-in window: allow popups for this site')

  const channel = new BroadcastChannel(CHANNEL)
  let cancel = () => {}
  const code = new Promise<string>((resolve, reject) => {
    cancel = () => reject(new SignInCancelled('Signing in was cancelled'))
    channel.onmessage = ({ data }: MessageEvent<CallbackMessage>) => {
      // another sign-in's, or a forged one
      if (data?.state !== state) return
      if (data.code) resolve(data.code)
      else reject(new PatchError(`GitHub didn't sign you in${data.error ? `: ${data.error}` : ''}`))
    }
  }).finally(() => channel.close())

  return { token: code.then(c => tokenFor(c, tokenUrl)), cancel }
}
