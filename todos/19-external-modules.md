---
status: new
type: feature
tags:
  - modules

---
# external modules

Let users publish and use modules that live outside this repo: an **open** marketplace with no curation and no backend of our own.

## Status

Phases 1–5 are implemented on `feat/plugins` (code in `src/lib/modules/`, contributor docs in `docs/publishing.md`); phase 6 (Faust) is left. Not yet tested in a real browser against a real published package.

How it ended up, where it differs from the plan below:
- **Imports are hoisted**: `useGraphData.execCommand` parses the program, fetches every `#import` first, then runs it synchronously as before (`exec.ts` is untouched; `#import` is a no-op meta command at run time). An import is usable on any line of the program, not only below it.
- **Alias = node name**: a worklet node made via `wf` is stored with `name: "wf"`; the patch's `modules` maps the alias to `{package, version, kind, integrity}`. Abstractions are frozen into `definitions`, so they need no network once imported.
- **Worklet code runs from a verified blob**: the main file is fetched, hashed (`sha256`, SRI format), and loaded from a `blob:` URL with a one-line prelude that shadows `registerProcessor`: names get a `package@version:` prefix (no clashes), `parameterDescriptors` come from the manifest with `defaultValue: 0`, `{dispose: true}` stops `process`, string params reach `onParam(name, value)`. So no SDK/base class is needed, but relative `import`s don't resolve: modules must be bundled.
- **Placeholders** are built by `AudioGraph` itself (`src/lib/audio_graph/Placeholder.ts`) for any node without a builder; on every reconcile it swaps placeholders and real nodes as modules load or get blocked.
- **Blame** (`src/lib/modules/blame.ts`, `hooks/useModuleBlame.ts`): `processorerror` → notice with "Block it"; hang = audio clock stalled 3s while running → block the module touched last (or all running), `AudioGraph.reset()`, notice; crash = per-tab breadcrumbs in localStorage (own tab id from sessionStorage, or another tab's gone stale for 3 min) → notice at startup. Blocked modules persist in localStorage and are re-enabled from the Libraries page. Built-in processors are *not* preloaded first: they read globals at call time, so it wouldn't protect them.
- **Libraries page** at `/graph/libraries` (menu, key `l`): npm search (which already returns weekly downloads), GitHub stars cached 24h in localStorage, README rendered with `marked` + DOMPurify, relative URLs pointed at jsDelivr. "Use" types `#import <pkg>@<version> as <alias>` into the console.
- Fetched files and exact-version manifests are kept in the Cache API (`cecile-modules`), so patches load offline.

Left to do:
- Faust (phase 6).
- Try it in a browser with a real published test package (abstraction + worklet), including a deliberately hanging worklet to check the watchdog, and whether `close()` of a hung context resolves.
- ~~A dev loop for contributors~~: done, `#import http://localhost:<port> as <alias>` (local hosts only, fetched with `no-store`, version `<version>-local.<hash>` so each change registers a new processor; re-importing replaces the ref and `GraphPage` invalidates that alias's audio nodes). Not tried in a real browser yet, notably Chrome's Local Network Access prompt from the deployed https site.
- GitHub as a second source (`github:alice/wavefolder@v1.2.0`, pinned to the commit), as discussed.
- Abstractions importing other modules; upgrading an imported module to a new version; carrying `modules` along with copy/paste between patches.
- The libraries page could be lazy-loaded (`marked` + DOMPurify grew the bundle).

## Principles

- **Open, uncurated**: anyone can publish, nobody reviews. Safety must therefore come from the module *format*, never from trust: a published module must not be able to run arbitrary JS on the main thread (it would get the page origin: localStorage patches, future auth tokens, DOM, network).
- **No backend**: npm is the registry, jsDelivr is the CDN, npm downloads + GitHub stars are the ratings.
- **Patches stay loadable**: a patch records the exact modules it depends on; a missing module never destroys the patch.

## Distribution: npm + jsDelivr

- A module is an npm package carrying the keyword `cecile-module` and a manifest in the `cecile` field of its `package.json` (the registry returns it with the version lookup, so resolving a module is one request): kind, category, entry file, Cécile API version.
- Contributors just `npm publish`; npm versions are immutable, so `pkg@1.2.0` is always the same bytes.
- Cécile fetches files from `https://cdn.jsdelivr.net/npm/<pkg>@<version>/<path>` (open CORS, global CDN), falling back to `unpkg.com` with the same URL shape.
- Discovery: `registry.npmjs.org/-/v1/search?text=keywords:cecile-module`.
- Ratings: weekly downloads from `api.npmjs.org/downloads/point/last-week/<pkg>`, stars from the GitHub API using the package's `repository` field. Our own rating system (accounts, votes, anti-abuse) is out of scope until there's a reason for it.

Module kinds, in the order we support them:

1. **abstractions**: JSON group definitions (same shape as `Patch.definitions`), built only from modules that already exist. Pure data, so safe by construction. This is the kind the first phases are built and tested with.
2. **worklet**: a hand-written `AudioWorkletProcessor` (phase 5).
3. **faust**: a `.dsp` source compiled in the browser to an AudioWorklet (phase 6). Same runtime path as worklets, but the processor code comes from the Faust compiler.

Main-thread JS modules (`{params, build}` like the built-in ones) are **never** loaded from the marketplace: they would run on the page origin. Audio-thread code (kinds 2 and 3) has no DOM, `fetch`, storage or dynamic `import()`, so the worst it can do is break audio or crash the tab, which is accepted as long as the culprit is identified.

## Phase 1: dynamic module registry

Today `nodes` (`src/lib/commands/node/nodes/index.ts`) is a static record and `commands = Object.keys(nodes)` is computed at import time; `buildNode`, `exec` (via `nodeBuilders`), `ConsoleInput` hints, the command palette and `AudioGraph` all read it.

- Turn it into a runtime registry (a store with subscribe), seeded with the built-ins, so modules loaded later appear in hints/palette/language at once.
- Namespaced ids for external modules: the npm package name (e.g. `@alice/wavefolder`). Built-ins keep their bare names.
- Fuzzy matching (`fuzzyFind`) runs over built-ins + aliases + definitions only, **not** over full external ids, so installing modules doesn't make `osc` ambiguous.

## Phase 2: `#import` and aliases in the language

Syntax:

```
#import @alice/wavefolder
#import @alice/wavefolder@1.2.0 as wf
wf > out
```

- `#import <package>[@<version>] [as <alias>]`, where `<package>` is written exactly as on npm (scoped `@alice/wavefolder` or unscoped `wavefolder`), so it's obvious where the module comes from. The current `MetaCommand` grammar already parses this (`args = ['@alice/wavefolder@1.2.0', 'as', 'wf']`), but parse `as` explicitly anyway (in the grammar or in the meta handler) so typos give a clear `CommandError`.
- Split the version on the last `@` that isn't the leading scope `@` (`@alice/wavefolder@1.2.0` → `@alice/wavefolder` + `1.2.0`).
- No version → resolve `latest` once at import time and pin the exact version in the patch.
- No `as` → the alias defaults to the package's last segment (`wavefolder`). Alias collisions with a built-in, a definition or another alias are an error, not a silent shadow.
- Aliases behave like definitions: they're part of the patch, they resolve in the same lookup as definitions + node types (`exec.ts`, the `fuzzyFind` over `Object.keys(ctx.definitions)` + `nodeBuilders`), and they're usable by the lines below the import in the same program.
- **Async problem**: meta commands are synchronous fire-and-forget (`execMeta`, `metaCommands: Record<string, (...args) => void>`), but an import has to fetch. Plan: before `execProgram`, a pre-pass collects the program's `#import` lines and awaits loading them (fetch manifest + files, register them); then the program runs synchronously as today, with the aliases in the env. If a fetch fails, the whole program applies nothing (same rule as a failing line).
- Cache fetched modules (Cache API or IndexedDB keyed by `pkg@version`) so patches with dependencies load offline after the first time.
- Docs: add `#import` and aliases to `docs/*.md` and the language section of the README.

## Phase 3: patch dependencies

- `SavedPatch` version 2 (`src/lib/patch/`): adds `modules: [{ id, version, alias, integrity }]`. Version-1 patches load with an empty list.
- On load, resolve every dependency (cache first, then jsDelivr) before building the graph. Verify `integrity` (sha256 of the fetched files, recorded at import time) and refuse a mismatch.
- A dependency that can't be loaded becomes a **placeholder node**: keeps its id, label, params, values and edges, renders as "missing: @alice/wavefolder@1.2.0", produces no audio, and is saved back unchanged, so the patch round-trips intact.

## Phase 4: external libraries page

A browsable page for discovering and installing modules. Comes **before** Faust support: abstractions are enough to make the page useful and to test the whole flow.

- Route under `/graph` (like `/graph/docs`, so the patch state survives), opened from the `AppMenu`.
- Lists the npm search results for `keywords:cecile-module`: name, description, author, version, kind, weekly downloads, GitHub stars, link to the repo. Sorted by popularity, with text search.
- The module's README (from jsDelivr) is shown on its detail view, **sanitized**: unlike `docs/*.md` it is untrusted markup.
- "Use" inserts `#import <id> as <alias>` into `ConsoleInput` (like the docs' "Try it" button) instead of having a separate install path, so the language stays the one way modules get into a patch.
- Lists the modules the current patch already imports, with their aliases.

## Phase 5: custom worklet modules

Contributors ship their own processor code, for DSP that Faust expresses badly (custom messaging, complex state, ...).

- The package contains one self-contained ES module calling `registerProcessor`, plus the manifest declaring params (`ParamData`; signal inlets/outlets give the inputs/outputs) and the processor name.
- One generic host node (`WorkletModuleNode`) builds every worklet module from its manifest. Contributors never write main-thread code.
- Accepted risks: hanging the audio thread, exhausting memory, tampering with the `AudioWorkletGlobalScope` shared by all processors of a context. Mitigations: load built-in processors before any third-party one, and treat every port message from a third-party processor as untrusted.
- **Blame**, the condition for accepting those risks:
  - *Exceptions*: an uncaught error in `process()` fires `processorerror` on that `AudioWorkletNode`, so the module is known exactly. Show the error on the node and in the console output; the node goes silent, the rest of the patch keeps playing.
  - *Hangs*: a watchdog notices `actx.currentTime` no longer advancing while the context is running, closes the context and rebuilds the patch with the suspect as a placeholder. Suspect = the custom module most recently created or changed; if that's ambiguous, rebuild with all custom worklets as placeholders and let the user re-enable them one at a time. To check: whether a hung audio thread lets `close()` resolve at all; if not, abandon the context for a new one (the stuck thread may keep a CPU core busy until reload, so tell the user to reload). Exact attribution would need the SDK base class to mark "inside `process()`" in a `SharedArrayBuffer`, which requires cross-origin isolation (COOP/COEP headers on the bucket and the edge service, see `infra/`): evaluate.
  - *Tab crashes* (e.g. out of memory): before building custom worklets, write a breadcrumb to localStorage listing the active ones, cleared once the patch is running stably. On the next start, if a breadcrumb is left, name those modules and offer to open the patch with them as placeholders.
  - *Tampering* with other processors can't be attributed: accepted.
- The libraries page labels these modules "custom code", distinct from abstractions and Faust.

## Phase 6: Faust modules

- Faust (GRAME, functional DSP language) compiles to WASM; `@grame/faustwasm` ships the compiler itself as WASM, so `.dsp` source is compiled in the browser into an AudioWorklet. A Faust program has no I/O at all, so it is safe to run uncurated.
- Lazy-load the compiler (several MB) on the first Faust import; cache compiled output per `pkg@version`.
- One generic host `CustomAudioNode` wraps any compiled Faust node: Faust UI items (`hslider`, `nentry`, `checkbox`, ...) become `ParamData` (name, default, min, max), the number of audio inputs/outputs becomes `input`/`output` params (`i1..`/`o1..` when there's more than one).
- To check with a prototype: whether faustwasm exposes UI items as `AudioParam`s the reconciler can write and connect into, and how to support the `input`+`number` (knob that can also be patched) pattern given Faust controls are control-rate. The worklet `defaultValue` rule (see the clip processor) applies if we feed params through `ConstantSourceNode`s.
- Contributors write and test in the Faust IDE (faustide.grame.fr), then publish the `.dsp` + the `cecile` manifest to npm.
- Faust must be compiled by us: precompiled Faust output would be indistinguishable from a custom worklet (phase 5).
- The generic host node exists (`src/lib/modules/worklet.ts`, `WorkletModuleNode`): a Faust module would produce a manifest from its UI items and reuse it.
