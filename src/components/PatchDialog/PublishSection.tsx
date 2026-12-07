import { SavedPatch } from '@/lib/patch'
import { forgetToken, NEW_TOKEN_URL, publish, readToken, storeToken, suggestRepoName, TOPIC } from '@/lib/showcase/github'
import { isRepoName, repositoryUrl, SharedRef, shareUrl } from '@/lib/showcase/ref'
import { FormEventHandler, useState } from 'react'
import { usePatchAttempt } from './usePatchAttempt'

// Shares the patch in the showcase: a public GitHub repository of the user's,
// written with a personal access token kept in this browser.
export default function PublishSection({ name, serialize, onPublished }: {
  name: string,
  serialize: () => SavedPatch,
  onPublished: (ref: SharedRef) => void,
}) {

  const [token, setToken] = useState(readToken)
  const [tokenInput, setTokenInput] = useState('')
  const [repo, setRepo] = useState(() => suggestRepoName(name))
  const [published, setPublished] = useState<SharedRef | null>(null)
  const [busy, setBusy] = useState(false)
  const { error, attempt, clearError } = usePatchAttempt()

  const usedToken = token ?? tokenInput.trim()

  const submit: FormEventHandler = e => {
    e.preventDefault()
    if (usedToken === '' || !isRepoName(repo)) return
    setBusy(true)
    attempt(async () => {
      const ref = await publish(usedToken, repo, serialize(), r => shareUrl(r))
      // kept once it has worked
      if (token === null) {
        storeToken(usedToken)
        setToken(usedToken)
      }
      setPublished(ref)
      onPublished(ref)
    }).finally(() => setBusy(false))
  }

  const forget = () => {
    forgetToken()
    setToken(null)
    setTokenInput('')
  }

  return (
    <section className="patch-dialog__section">
      <h2>Share on GitHub</h2>
      <p className="patch-dialog__note">
        Publishes the patch to a public repository of yours with the <code>{TOPIC}</code> topic,
        so it shows in the showcase and gets a link anyone can open.
      </p>

      <form onSubmit={submit}>
        {token === null &&
          <>
            <p className="patch-dialog__note">
              Cécile needs a GitHub token to write for you:{' '}
              <a href={NEW_TOKEN_URL} target="_blank" rel="noopener noreferrer">create a classic token</a>{' '}
              with the <code>public_repo</code> scope (it's preselected), then paste it here.
              It's kept in this browser only.
            </p>
            <div className="patch-dialog__row">
              <input
                type="password"
                placeholder="ghp_…"
                autoComplete="off"
                value={tokenInput}
                onChange={e => { setTokenInput(e.target.value); clearError() }}
              />
            </div>
          </>
        }

        <div className="patch-dialog__row">
          <input
            placeholder="Repository name"
            value={repo}
            onChange={e => { setRepo(e.target.value); setPublished(null); clearError() }}
          />
          <button type="submit" disabled={busy || usedToken === '' || !isRepoName(repo)}>
            {busy ? 'Publishing…' : 'Publish'}
          </button>
        </div>
      </form>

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
          Using the token saved in this browser. <button type="button" className="patch-dialog__link" onClick={forget}>Forget it</button>
        </p>
      }
    </section>
  )
}
