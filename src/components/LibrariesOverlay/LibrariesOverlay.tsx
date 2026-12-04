import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { Link, useNavigate, useOutletContext } from "react-router-dom"
import { CloseIcon, StarIcon } from "@/components/icons"
import { DocsOutletContext } from "@/components/DocsOverlay/DocsOverlay"
import { CatalogEntry, fetchDetails, fetchStars, filterModules, KEYWORD, ModuleDetails, renderReadme, searchModules } from "@/lib/modules/catalog"
import { keyOf, registry } from "@/lib/modules/registry"
import { isAlias, suggestAlias } from "@/lib/modules/spec"
import { ModuleKind } from "@/lib/modules/manifest"
import '@/components/DocsOverlay/DocsOverlay.scss'
import './LibrariesOverlay.scss'

const KIND_LABELS = {
  abstraction: 'Abstraction: a group built from existing modules',
  worklet: 'Custom code: runs its own audio processor',
}

const formatCount = (n: number) => Intl.NumberFormat(undefined, { notation: 'compact' }).format(n)

// Browses the modules published on npm and the ones the patch imports.
// Rendered over the editor like the docs, so the patch survives; using a
// module types its #import into the console, the one way modules get in.
export default function LibrariesOverlay() {
  const navigate = useNavigate()
  const { loadCommand, imports, removeModule, instancesOf } = useOutletContext<DocsOutletContext>()
  useSyncExternalStore(registry.subscribe, () => registry.version)
  const [selected, setSelected] = useState<string | null>(null)

  const close = () => navigate('/graph')

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key != 'Escape') return
      if (selected) setSelected(null)
      else navigate('/graph')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selected, navigate])

  const use = (command: string) => {
    loadCommand(command)
    close()
  }

  const blocked = Object.entries(registry.blockedModules())

  return (
    <div className="docs-overlay" onClick={close}>
      <div className="docs-overlay__panel" onClick={e => e.stopPropagation()}>
        <nav className="docs-overlay__nav">
          <button className={selected ? 'libraries__nav' : 'libraries__nav active'} onClick={() => setSelected(null)}>
            Libraries
          </button>
          {selected && <span className="libraries__nav active">{selected}</span>}
          <button className="docs-overlay__close" title="Close (Esc)" onClick={close}><CloseIcon /></button>
        </nav>

        <div className="docs-overlay__scroll">
          <div className="docs-overlay__content libraries">
            {selected
              ? <Details name={selected} imports={Object.values(imports)} onUse={use} />
              : <>
                {Object.keys(imports).length > 0 &&
                  <section>
                    <h2>In this patch</h2>
                    <ul className="libraries__list">
                      {Object.entries(imports).map(([alias, ref]) => {
                        const problem = ref.kind == 'worklet' ? registry.problem(ref) : undefined
                        return (
                          <li key={alias} className="libraries__imported">
                            <button className="libraries__entry" onClick={() => setSelected(ref.package)}>
                              <strong>{alias}</strong> <span>{keyOf(ref)}</span>
                              {problem && <em className="libraries__problem">{problem}</em>}
                            </button>
                            <RemoveButton alias={alias} kind={ref.kind} instances={instancesOf(alias)} onRemove={removeModule} />
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                }

                {blocked.length > 0 &&
                  <section>
                    <h2>Blocked</h2>
                    <p>These modules don't run, here or in any patch, until re-enabled.</p>
                    <ul className="libraries__list">
                      {blocked.map(([key, reason]) =>
                        <li key={key} className="libraries__blocked">
                          <span><strong>{key}</strong>: {reason}</span>
                          <button onClick={() => registry.unblock(key)}>Re-enable</button>
                        </li>
                      )}
                    </ul>
                  </section>
                }

                <Catalog onSelect={setSelected} />
              </>
            }
          </div>
        </div>
      </div>
    </div>
  )
}

// Removing a module the patch still uses asks first, saying what happens to
// its nodes. Either way it's one undo step.
function RemoveButton({ alias, kind, instances, onRemove }: {
  alias: string,
  kind: ModuleKind,
  instances: number,
  onRemove: (alias: string) => void,
}) {
  const [confirming, setConfirming] = useState(false)

  if (!confirming || instances == 0)
    return (
      <button
        className="libraries__remove"
        title="Remove from this patch"
        onClick={() => instances == 0 ? onRemove(alias) : setConfirming(true)}
      >
        Remove
      </button>
    )

  const nodes = instances == 1 ? '1 node uses it' : `${instances} nodes use it`
  const consequence = kind == 'worklet'
    ? 'they stay as silent placeholders, keeping their params and wires.'
    : 'they stay as plain groups and keep working.'
  return (
    <span className="libraries__confirm">
      <span>{nodes}: {consequence}</span>
      <button className="libraries__remove" onClick={() => onRemove(alias)}>Remove</button>
      <button onClick={() => setConfirming(false)}>Cancel</button>
    </span>
  )
}

function Catalog({ onSelect }: { onSelect: (name: string) => void }) {
  const [query, setQuery] = useState('')
  const [all, setAll] = useState<CatalogEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  // the whole catalog once, filtered here as the query changes
  useEffect(() => {
    let cancelled = false
    searchModules()
      .then(found => { if (!cancelled) setAll(found) })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)) })
    return () => { cancelled = true }
  }, [])

  const entries = useMemo(() => all && filterModules(all, query), [all, query])

  return (
    <section>
      <h2>Published modules</h2>
      <p>
        Anyone can publish a module: they're npm packages with the <code>{KEYWORD}</code> keyword,
        and nobody reviews them. See <Link to="/graph/docs/publishing">publishing a module</Link>.
      </p>
      <input
        className="libraries__search"
        type="search"
        placeholder="Search modules"
        value={query}
        onChange={e => setQuery(e.target.value)}
        autoFocus
      />
      {error && <p className="libraries__problem">{error}</p>}
      {entries == null && !error && <p>Searching…</p>}
      {entries?.length == 0 && <p>No modules found.</p>}
      <ul className="libraries__list">
        {entries?.map(entry =>
          <li key={entry.name}>
            <button className="libraries__entry" onClick={() => onSelect(entry.name)}>
              <span className="libraries__title">
                <strong>{entry.name}</strong> <span>{entry.version}</span>
                {entry.publisher && <span> by {entry.publisher}</span>}
              </span>
              {entry.description && <span className="libraries__description">{entry.description}</span>}
              <Tags keywords={entry.keywords} />
              <Ratings repository={entry.repository} weeklyDownloads={entry.weeklyDownloads} />
            </button>
          </li>
        )}
      </ul>
    </section>
  )
}

// a package's own keywords: the one every module has says nothing
function Tags({ keywords }: { keywords?: string[] }) {
  const tags = keywords?.filter(k => k != KEYWORD) ?? []
  if (tags.length == 0) return null
  return (
    <span className="libraries__tags">
      {tags.map(tag => <span key={tag}>{tag}</span>)}
    </span>
  )
}

function Ratings({ repository, weeklyDownloads }: { repository?: string, weeklyDownloads?: number }) {
  const [stars, setStars] = useState<number>()

  useEffect(() => {
    let cancelled = false
    fetchStars(repository).then(s => { if (!cancelled) setStars(s) })
    return () => { cancelled = true }
  }, [repository])

  return (
    <span className="libraries__ratings">
      {stars !== undefined && <span title="GitHub stars"><StarIcon /> {formatCount(stars)}</span>}
      {weeklyDownloads !== undefined && <span title="Downloads last week">{formatCount(weeklyDownloads)}/week</span>}
    </span>
  )
}

function Details({ name, imports, onUse }: {
  name: string,
  imports: { package: string, version: string }[],
  onUse: (command: string) => void,
}) {
  const [details, setDetails] = useState<ModuleDetails | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [alias, setAlias] = useState(suggestAlias(name))

  useEffect(() => {
    let cancelled = false
    fetchDetails(name)
      .then(d => { if (!cancelled) setDetails(d) })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)) })
    return () => { cancelled = true }
  }, [name])

  if (error) return <p className="libraries__problem">{error}</p>
  if (details == null) return <p>Loading…</p>

  const { manifest } = details
  const imported = imports.find(i => i.package == name)

  return (
    <article>
      <h1>{details.name} <small>{details.version}</small></h1>
      {details.description && <p>{details.description}</p>}

      {'error' in manifest
        ? <p className="libraries__problem">Not usable in Cécile: {manifest.error}</p>
        : <>
          <p className={manifest.kind == 'worklet' ? 'libraries__kind libraries__kind--code' : 'libraries__kind'}>
            {KIND_LABELS[manifest.kind]}
          </p>
          <div className="libraries__use">
            <label>
              Use as
              <input value={alias} onChange={e => setAlias(e.target.value)} size={Math.max(alias.length, 6)} />
            </label>
            <button
              disabled={!isAlias(alias)}
              onClick={() => onUse(`#import ${name}@${details.version} as ${alias}`)}
            >
              Use
            </button>
            {imported && <span>This patch has {imported.package}@{imported.version}</span>}
          </div>
        </>
      }

      <p className="libraries__links">
        <a href={`https://www.npmjs.com/package/${name}`} target="_blank" rel="noopener noreferrer">npm</a>
        {details.repository && <a href={details.repository} target="_blank" rel="noopener noreferrer">Repository</a>}
      </p>

      {details.readme &&
        <div
          className="libraries__readme"
          dangerouslySetInnerHTML={{ __html: renderReadme(details.readme, details.name, details.version) }}
        />
      }
    </article>
  )
}
