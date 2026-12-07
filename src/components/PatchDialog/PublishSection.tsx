import { SavedPatch } from '@/lib/patch'
import { forgetToken, publish, readToken, storeToken, suggestRepoName, TokenError, TOPIC } from '@/lib/showcase/github'
import { signIn } from '@/lib/showcase/oauth'
import { isRepoName, repositoryUrl, SharedRef, shareUrl } from '@/lib/showcase/ref'
import { FormEventHandler, useEffect, useRef, useState } from 'react'
import { usePatchAttempt } from './usePatchAttempt'

// Shares the patch in the showcase: a public GitHub repository of the user's,
// written with the token signing in to GitHub gives, kept in this browser.
export default function PublishSection({ name, serialize, onPublished }: {
  name: string,
  serialize: () => SavedPatch,
  onPublished: (ref: SharedRef) => void,
}) {

  const [token, setToken] = useState(readToken)
  const [repo, setRepo] = useState(() => suggestRepoName(name))
  const [published, setPublished] = useState<SharedRef | null>(null)
  const [status, setStatus] = useState<'idle' | 'signing-in' | 'publishing'>('idle')
  const { error, attempt, clearError } = usePatchAttempt()
  // gives up waiting for the sign-in window
  const cancelSignIn = useRef<(() => void) | null>(null)

  useEffect(() => () => cancelSignIn.current?.(), [])

  const submit: FormEventHandler = e => {
    e.preventDefault()
    if (!isRepoName(repo) || status != 'idle') return
    attempt(async () => {
      try {
        let used = token
        if (used === null) {
          // opened right away, from the click: a popup opened later is blocked
          const { token: signedIn, cancel } = signIn()
          cancelSignIn.current = cancel
          setStatus('signing-in')
          used = await signedIn
          storeToken(used)
          setToken(used)
        }
        setStatus('publishing')
        const ref = await publish(used, repo, serialize(), r => shareUrl(r))
        setPublished(ref)
        onPublished(ref)
      } catch (e) {
        // the next publish signs in again
        if (e instanceof TokenError) signOut()
        throw e
      } finally {
        cancelSignIn.current = null
        setStatus('idle')
      }
    })
  }

  const signOut = () => {
    forgetToken()
    setToken(null)
  }

  return (
    <section className="patch-dialog__section">
      <h2>Share on GitHub</h2>
      <p className="patch-dialog__note">
        Publishes the patch to a public repository of yours with the <code>{TOPIC}</code> topic,
        so it shows in the showcase and gets a link anyone can open.
        {token === null && ' Publishing asks you to sign in to GitHub first.'}
      </p>

      <form onSubmit={submit}>
        <div className="patch-dialog__row">
          <input
            placeholder="Repository name"
            value={repo}
            onChange={e => { setRepo(e.target.value); setPublished(null); clearError() }}
          />
          {status == 'signing-in'
            ? <button type="button" onClick={() => cancelSignIn.current?.()}>Cancel sign-in</button>
            : <button type="submit" disabled={status != 'idle' || !isRepoName(repo)}>
              {status == 'publishing' ? 'Publishing…' : 'Publish'}
            </button>
          }
        </div>
      </form>

      {status == 'signing-in' && <p className="patch-dialog__note">Waiting for GitHub: sign in in the window that opened.</p>}

      {repo !== '' && !isRepoName(repo) &&
        <p className="patch-dialog__note">Letters, digits, <code>.</code>, <code>-</code> and <code>_</code> only.</p>
      }

      {error && <div className="patch-dialog__error">{error}</div>}

      {published &&
        <div className="patch-dialog__published">
          <p>
            Published to{' '}
            <a href={repositoryUrl(published)} target="_blank" rel="noopener noreferrer">
              {published.owner}/{published.repo}
            </a>. Share this link:
          </p>
          <div className="patch-dialog__row">
            <input readOnly value={shareUrl(published)} onFocus={e => e.target.select()} />
            <button type="button" onClick={() => navigator.clipboard?.writeText(shareUrl(published))}>Copy</button>
          </div>
          <p className="patch-dialog__note">GitHub may take a few minutes to serve the new version.</p>
        </div>
      }

      {token !== null &&
        <p className="patch-dialog__note">
          Signed in to GitHub in this browser. <button type="button" className="patch-dialog__link" onClick={signOut}>Sign out</button>
        </p>
      }
    </section>
  )
}
