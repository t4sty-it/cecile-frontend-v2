import { notify } from "./notices"
import { keyOf, LoadedModule, registry } from "./registry"

// Third-party worklets may break audio; that's accepted as long as the
// culprit is named. Three cases:
// - an exception in process(): the browser reports it on that very node
// - a hang: the audio clock stops; the suspect is the module touched last
// - a tab crash: noticed at the next start, from a breadcrumb left behind

export function reportModuleError(alias: string, module: LoadedModule, message: string) {
  const key = keyOf(module.ref)
  console.error(`module ${alias} (${key}) ${message}`)
  notify(`Module "${alias}" (${key}) ${message}. It's silent until the patch is reloaded.`, {
    label: 'Block it',
    run: () => registry.block(key, message),
  })
}

// The audio clock of a running context advances unless the audio thread is
// stuck; a few silent seconds in a row are a hang.
export function watchAudioClock(
  context: () => AudioContext | undefined,
  onHang: () => void,
  { interval = 1000, ticks = 3 } = {},
): () => void {
  let last: number | undefined
  let stalled = 0
  const timer = setInterval(() => {
    const ctx = context()
    if (ctx == null || ctx.state != 'running') {
      last = undefined
      stalled = 0
      return
    }
    stalled = ctx.currentTime === last ? stalled + 1 : 0
    last = ctx.currentTime
    if (stalled >= ticks) {
      last = undefined
      stalled = 0
      onHang()
    }
  }, interval)
  return () => clearInterval(timer)
}

// Each tab keeps a breadcrumb listing the external worklets it's running,
// refreshed while it lives and removed when it closes or reloads. A tab that
// finds its own breadcrumb at startup crashed (the tab id survives a reload
// in sessionStorage); one left by another tab and gone stale belongs to a
// tab that died. Background tabs' timers may run once a minute, hence the
// long staleness.
const BREADCRUMBS_KEY = 'cecile:running-modules'
const TAB_KEY = 'cecile:tab'
const REFRESH = 30_000
const STALE_AFTER = 3 * 60_000

const tabId = () => {
  try {
    const id = sessionStorage.getItem(TAB_KEY) ?? Math.random().toString(36).slice(2)
    sessionStorage.setItem(TAB_KEY, id)
    return id
  } catch {
    return Math.random().toString(36).slice(2)
  }
}

type Breadcrumbs = Record<string, { modules: string[], at: number }>

const readBreadcrumbs = (): Breadcrumbs => {
  try {
    return JSON.parse(localStorage.getItem(BREADCRUMBS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

const writeBreadcrumbs = (b: Breadcrumbs) => {
  try {
    localStorage.setItem(BREADCRUMBS_KEY, JSON.stringify(b))
  } catch {
    // no crash detection without storage
  }
}

// `update` should also be called whenever what's running changes
export function startCrashGuard(running: () => string[]): { update: () => void, stop: () => void } {
  const tab = tabId()

  // what the dead tabs were running
  const now = Date.now()
  const isDead = ([id, b]: [string, Breadcrumbs[string]]) => id == tab || now - b.at > STALE_AFTER
  const all = Object.entries(readBreadcrumbs())
  const suspects = [...new Set(all.filter(isDead).flatMap(([, b]) => b.modules))]
    .filter(key => !(key in registry.blockedModules()))
  writeBreadcrumbs(Object.fromEntries(all.filter(e => !isDead(e))))

  if (suspects.length > 0)
    notify(`The last session ended unexpectedly while running ${suspects.join(', ')}. If the page crashed, one of them may be the cause.`, {
      label: suspects.length == 1 ? 'Block it' : 'Block them',
      run: () => suspects.forEach(key => registry.block(key, 'running when the page crashed')),
    })

  const update = () => {
    const modules = running()
    const { [tab]: _, ...others } = readBreadcrumbs()
    writeBreadcrumbs(modules.length > 0 ? { ...others, [tab]: { modules, at: Date.now() } } : others)
  }
  const remove = () => {
    const { [tab]: _, ...others } = readBreadcrumbs()
    writeBreadcrumbs(others)
  }

  const timer = setInterval(update, REFRESH)
  window.addEventListener('pagehide', remove)
  // back from the bfcache: running again
  window.addEventListener('pageshow', update)
  update()

  return {
    update,
    stop: () => {
      clearInterval(timer)
      window.removeEventListener('pagehide', remove)
      window.removeEventListener('pageshow', update)
      remove()
    },
  }
}
