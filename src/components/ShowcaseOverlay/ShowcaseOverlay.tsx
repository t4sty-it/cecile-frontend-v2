import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { CloseIcon, StarIcon } from "@/components/icons"
import { filterShowcase, PATCH_FILE, searchShowcase, ShowcaseEntry, TOPIC } from "@/lib/showcase/github"
import { formatSharedRef, repositoryUrl, SharedRef } from "@/lib/showcase/ref"
import '@/components/DocsOverlay/DocsOverlay.scss'
import '@/components/LibrariesOverlay/LibrariesOverlay.scss'

const formatCount = (n: number) => Intl.NumberFormat(undefined, { notation: 'compact' }).format(n)

// The patches people shared on GitHub, most starred first. Picking one puts
// it in the url hash, where the editor takes over: it asks, then loads.
export default function ShowcaseOverlay() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [all, setAll] = useState<ShowcaseEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const close = () => navigate('/graph')

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key == 'Escape') navigate('/graph')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigate])

  useEffect(() => {
    let cancelled = false
    searchShowcase()
      .then(found => { if (!cancelled) setAll(found) })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)) })
    return () => { cancelled = true }
  }, [])

  const entries = useMemo(() => all && filterShowcase(all, query), [all, query])

  const open = (entry: ShowcaseEntry) => {
    const ref: SharedRef = { provider: 'github', owner: entry.owner, repo: entry.repo }
    navigate(`/graph#${formatSharedRef(ref)}`)
  }

  return (
    <div className="docs-overlay" onClick={close}>
      <div className="docs-overlay__panel" onClick={e => e.stopPropagation()}>
        <nav className="docs-overlay__nav">
          <span className="libraries__nav active">Showcase</span>
          <button className="docs-overlay__close" title="Close (Esc)" onClick={close}><CloseIcon /></button>
        </nav>

        <div className="docs-overlay__scroll">
          <div className="docs-overlay__content libraries">
            <section>
              <h2>Shared patches</h2>
              <p>
                Public GitHub repositories with the <code>{TOPIC}</code> topic and
                a <code>{PATCH_FILE}</code>: share yours from the save dialog.
                Nobody reviews them, so before one loads you'll see what it downloads and opens.
              </p>
              <input
                className="libraries__search"
                type="search"
                placeholder="Search patches"
                value={query}
                onChange={e => setQuery(e.target.value)}
                autoFocus
              />
              {error && <p className="libraries__problem">{error}</p>}
              {entries == null && !error && <p>Searching…</p>}
              {entries?.length == 0 && <p>No patches found.</p>}
              <ul className="libraries__list">
                {entries?.map(entry =>
                  <li key={`${entry.owner}/${entry.repo}`} className="libraries__imported">
                    <button className="libraries__entry" onClick={() => open(entry)}>
                      <span className="libraries__title">
                        <strong>{entry.repo}</strong> <span>by {entry.owner}</span>
                      </span>
                      {entry.description && <span className="libraries__description">{entry.description}</span>}
                      <span className="libraries__ratings">
                        <span title="GitHub stars"><StarIcon /> {formatCount(entry.stars)}</span>
                        {entry.updatedAt && <span>updated {new Date(entry.updatedAt).toLocaleDateString()}</span>}
                      </span>
                    </button>
                    <a
                      className="libraries__repo"
                      href={repositoryUrl({ provider: 'github', owner: entry.owner, repo: entry.repo })}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      GitHub
                    </a>
                  </li>
                )}
              </ul>
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}
