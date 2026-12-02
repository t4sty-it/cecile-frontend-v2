import { MouseEvent, useEffect, useRef } from "react"
import { NavLink, useLocation, useNavigate, useOutletContext, useParams } from "react-router-dom"
import { docs } from "@/lib/docs"
import { CloseIcon } from "@/components/icons"
import { Imports } from "@/lib/modules/registry"
import './DocsOverlay.scss'

// what the overlays rendered over the editor (docs, libraries) get from it
export type DocsOutletContext = {
  loadCommand: (command: string) => void,
  // the modules the current patch imports, by alias
  imports: Imports,
  // drops a module from the patch (one undo step); its nodes become placeholders
  removeModule: (alias: string) => void,
  // how many nodes of the patch use the module
  instancesOf: (alias: string) => number,
}

// Rendered over the graph page (as a child route) rather than as a page of
// its own, so opening the docs doesn't unmount the editor and lose the patch
export default function DocsOverlay() {
  const { page = '' } = useParams()
  const { hash } = useLocation()
  const navigate = useNavigate()
  const { loadCommand } = useOutletContext<DocsOutletContext>()
  const scrollRef = useRef<HTMLDivElement>(null)

  const close = () => navigate('/graph')

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => e.key == 'Escape' && close()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  useEffect(() => {
    const target = hash && document.getElementById(decodeURIComponent(hash.slice(1)))
    if (target) target.scrollIntoView()
    else scrollRef.current?.scrollTo(0, 0)
  }, [page, hash])

  const onClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement

    // "Try it" buttons on ```cecile snippets (see plugins/markdown.ts)
    const snippet = target.closest('.docs-snippet__load')?.parentElement?.querySelector('code')
    if (snippet) {
      loadCommand(snippet.textContent ?? '')
      close()
      return
    }

    // links in the compiled markdown are plain <a>s: route internal ones
    // through the router instead of reloading the page
    const link = target.closest('a')
    if (!link || link.target) return

    const url = new URL(link.href)
    if (url.origin != location.origin) return

    e.preventDefault()
    navigate(url.pathname + url.hash)
  }

  const html = docs[page]

  return (
    <div className="docs-overlay" onClick={close}>
      <div className="docs-overlay__panel" onClick={e => e.stopPropagation()}>
        <nav className="docs-overlay__nav">
          <NavLink to="/graph/docs" end>Readme</NavLink>
          <NavLink to="/graph/docs/language">Language</NavLink>
          <NavLink to="/graph/docs/modules">Modules</NavLink>
          <NavLink to="/graph/docs/shortcuts">Shortcuts</NavLink>
          <NavLink to="/graph/docs/publishing">Publishing</NavLink>
          <button className="docs-overlay__close" title="Close (Esc)" onClick={close}><CloseIcon /></button>
        </nav>

        <div className="docs-overlay__scroll" ref={scrollRef}>
          {html != null
            ? <article
                className="docs-overlay__content"
                onClick={onClick}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            : <article className="docs-overlay__content">
                <p>No such page.</p>
              </article>
          }
        </div>
      </div>
    </div>
  )
}
