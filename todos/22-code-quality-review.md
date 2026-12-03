---
status: done
type: task
tags:
  - code-quality
  - refactor
---
# code quality review

Code quality review done on 2026-12-03, on `feat/param-units` (2127acc).
Baseline: `bun run lint`, `tsc` and `bun test` (144 tests) all pass. The issues
below are what's left, roughly most important first.

## Status (2026-12-03)

Fixed on branch `chore/code-quality`, one commit per fix (31 commits, each
passing tsc and the tests; 171 tests in the end). Checked items are done.
Still open, on purpose:

- **Two `Graph` models**: not merged. It's a wide refactor; edges now hold
  `ParamRef`s, so they can't read stale values, which was the concrete risk.
- **`AppNode` memo**: the canvas now indexes params and memoizes its
  `Graph` and view, but `AppNode` isn't `memo`: its callbacks are closures
  made per render, so that first needs them to take ids.
- **`runProgram` tests**: it's pure now (`lib/patch/run.ts`), but importing
  the built-in nodes pulls in Vite-only `?worker&url` imports that bun can't
  load. Testing it needs those isolated first.
- **Module blob URLs**: left unrevoked on purpose. An undo can bring back an
  older version of a local module, and after an AudioContext reset its URL
  is needed again.
- **"Cécile 2.0" header**: it's the product name (the splash page says the
  same), not a version.
- **`TODO` in `nodes/out.ts`**: a design note, left for you.
- **Component and `useHistory` tests**: not added (no React test setup);
  `lib/history` is tested.

## Bugs / robustness

- [x] **No error boundary.** The router has no `errorElement` and there's no
  `ErrorBoundary`. Anything thrown during render, or in the reconcile
  `useEffect` (`screens/graph/index.tsx:180`), e.g. `Edge destination not
  found`, replaces the editor with React Router's default error page and
  **loses the unsaved patch**. Add a boundary around `GraphPage`, and make
  `AudioGraph.reconcile` log and skip a bad node/edge instead of throwing.
- [x] **`reconcile` isn't atomic.** If `createAudioEdges` throws halfway
  through (`AudioGraph.ts:279`), the edges already connected never reach
  `this.edges`, so they never get disconnected later. The same applies to
  `createAudioParams`. Handle each item on its own (try/catch per item) and
  record what actually got applied.
- [x] **Clicking an inlet without dragging throws.** A mouseup on a connector
  with no connection started runs `endConnection`, which does
  `throw 'Connection not started'` (`useConnectionEvents.ts:12`). Make that
  case a no-op.
- [x] **Stale closure in `toggleConnection`** (`useGraphData.ts:61`). `edgeIdx`
  is computed on the render's `edges` but applied with `s.edges.toSpliced`
  on the history's latest snapshot. Look up the index inside the updater.
- [x] **Edges store copies of `Param`s** (`data/Edge.ts`: `src: Param, dst:
  Param`), while `CLAUDE.md` says edges reference param ids. `updateParam`
  doesn't update those copies, so `edge.src.value` etc. go stale. The
  representation also differs from `lib/graph`'s (`src/dst` as ids), which
  is why there are conversions in `useGraphData.run` (`newParams.find(...)!`,
  O(E·P), with a non-null assertion). Store `{srcId, dstId}` and resolve when
  needed.
- [x] **Corrupt patch storage gets wiped on save.** `patch/storage.ts:read()`
  returns `{}` when the JSON is invalid, and `savePatch` then overwrites the
  key, deleting every saved patch. Don't write when the read failed, or back
  up the raw value first.
- [x] **Meta commands run even when the program fails.** `execLines` runs
  `execMeta` immediately (`exec.ts:174`). If a later line throws, the diff
  isn't applied (as documented) but the meta side effects have already
  happened. Collect the metas and run them only once the whole program
  succeeds.
- [x] **An unknown meta command fails silently.** `execMeta` only does
  `console.error` (`exec.ts:277`). It should throw a `CommandError` so the
  console shows it.
- [x] **An option param with no match silently becomes `undefined`.**
  `_toValuedParam` (`exec.ts:352`) assigns `fuzzyFilter(...)[0]?.value`. It
  should throw a `CommandError` ("no option X for param Y").
- [x] **Division by zero / `NaN` in param expressions** (`exec.ts:61`) end up
  in the param as `Infinity`/`NaN` (only `evalParamInput` filters out
  `NaN`). Validate in `execCreate` too.
- [x] **`Graph.inputParams/outputParams`** (`data/Graph.ts:45`) do
  `this.parentNode(p).id`, which crashes on a param whose parent isn't in
  `nodes` (an orphan param, or a view with a subset of nodes). Compare
  `p.parentId === node.id` directly. The `?? []` after `filter` is dead code.

## Code consistency

- [x] **`throw` of strings** in 17 places (`AudioGraph.ts` ×11, `exec.ts:299,304`
  including `throw '???'`, `store.tsx:19`, `Point.ts:19`, `AppGraph.tsx:88`,
  `useConnectionEvents.ts:12`). No stack trace, and `instanceof Error` checks
  miss them. Use `Error` (or `CommandError` where it's user input). Consider
  the `@typescript-eslint/only-throw-error` rule (needs type-aware lint).
- [x] **IDs from `Math.random()`** (`useGraphData.ts:21`,
  `commands/node/index.ts:28,43`, `box/index.ts:4`). They look like
  `"0.123…"`. Collisions are unlikely but possible, and several places rely
  on their format (`AudioGraph.ts:94`: "param ids are numbers as strings:
  they never contain the separator"; `AppGraph.tsx:159` key
  `edge.src.id + edge.dst.id` without a separator). Centralize a single
  `newId()` with `crypto.randomUUID()`, and build edge ids/keys in one place.
- [x] **No-op that misleads in `CustomAudioNode`** (`custom.ts:27`):
  `this.connect = this.out.connect` assigns `GainNode.prototype.connect` to
  itself (unbound), so `this.connect` still connects the input. The README
  documents the trap instead of removing it. Remove the line (and the note
  in the node README).
- [x] **Layout constants duplicated** in three places: `exec.ts:488-508`
  (220/60/8/25), `data/Graph.ts:8-10` and the AppNode/AppParam SCSS. Move
  them into a single module (and ideally into CSS custom properties).
- [x] **`horizontalOffset(idx/2)`** (`exec.ts:254`) assumes terms and
  connectors alternate ("1 every 2 commands is a selector", which is wrong:
  it's a connector). Compute the index of the term among the terms.
- [x] **Leftover debug `console.log`s** in `AudioGraph.ts` (8, several per
  reconcile, so on every frame of a drag: "updating N params"). Remove them
  or put them behind a debug flag.
- [x] **Typos / leftovers**: `'Audio Graph not inizialized'`, `'not and
  audio node'` (`AudioGraph.ts:141,293`), `/* ts-stfu */` casts
  (`AudioGraph.ts:273,289`, use a typed overload or a helper), the
  commented-out code at `AudioGraph.ts:209`, and the `TODO` in
  `nodes/out.ts:13`.
- [x] **Dead code**: `crud`/`CRUD` in `contexts/store.tsx`; `outerJoin`,
  `select`, `intersect`, `map` in `lib/set` (check which ones are only used
  in tests); `commands` in `commands/node/index.ts:49`.
- [x] **`lib/set`'s `Set` type shadows the global `Set`**, which forces
  `globalThis.Set` in `AudioGraph.ts`. Rename it (`IdSet`/`Keyed`).
- [x] **`onMidiLearned` doesn't pass `graph.nodeTypes`** to `buildNode`
  (`screens/graph/index.tsx:134`), while `onPaletteSelect` does. That's fine
  for built-ins, inconsistent for modules.
- [ ] **Hardcoded "Cécile 2.0" header** (`screens/graph/index.tsx:245`),
  while `package.json` is at `0.9.0`.

## Performance

- [x] **`lib/set` is quadratic**: `subtract`/`intersect`/`select` use
  `Object.keys(...).includes(k)` instead of `k in set`. They're used on every
  reconcile.
- [x] **`AudioGraph.reconcileParams` calls `updateParam` on every live param
  on every reconcile** (so on every mousemove during a drag, since node
  positions are part of the same state). Reconcile only when the audio part
  of the graph changes (memoize nodes/params/edges without positions), or
  compare `Param` references.
- [ ] **Canvas render is O(N·P) and not memoized**: `new Graph(...)` on every
  render, `inputParams`/`outputParams` filter every param for each node
  (called 2–3 times per node), `AppNode` isn't `memo`, and the callbacks are
  recreated on every render. During a drag the whole canvas re-renders on
  every frame. Index params by `parentId` once and memoize `AppNode`.
- [x] **`useGraphData`**: `nodeTypesOf(...)` recreates every module's node
  type on every render; `removeNodes` uses `removed.includes` inside
  `filter` (O(N²)): use a `Set`.
- [x] **`useAudioGraph`**: `useRef(new AudioGraph())` constructs a
  throwaway `AudioGraph` on every render (use a lazy init). The
  `AudioContext` is never closed on unmount.
- [x] **Unbounded history** (`lib/history`): it keeps every snapshot forever,
  including `File`s (samples). Add a limit (e.g. 200 steps).
- [ ] **Module blob URLs are never revoked** (`registry.ts:298`). Every change
  to a local module creates a new one.

## Architecture / maintainability

- [x] **`GraphPage` (306 lines) does too much**: selection, clipboard,
  undo/redo, shortcuts, autocomplete (`onInput`, which belongs in
  `ConsoleInput`), module invalidation, reconcile, menu, dialogs. Extract
  `useClipboard`, `useAudioReconcile`, `useConsoleHints` and the shortcut
  list.
- [x] **`useGraphData` (288 lines)** mixes state mutations with the language
  pipeline (`run`: imports, builders, conversion to `lib/graph`). Move `run`
  into a pure function under `lib/lang` or `lib/patch`, so it can be tested
  without React.
- [ ] **Two `Graph` models** (`data/Graph` with arrays and param-object
  edges, `lib/graph` with `Set`s and id edges) plus `GraphData` in
  `lib/group`. Converting between them is repeated (`langGraphOf`,
  `newEdges.map(...)`). Consider converging on one serializable model, with
  the UI helpers as functions.
- [x] **Keyboard shortcuts on `keyup`** (`useKeyboardShortcuts.ts:307`): no
  key repeat (holding Ctrl+Z), and the `Modifiers` type mixes in `Space`,
  `Delete` and `Backspace`.
- [x] **`renderReadme`** (`catalog.ts:169`) passes the base URL to a global
  DOMPurify hook through a mutable module-level variable. It works because
  it's synchronous, but it's fragile: a `DOMPurify` instance of its own
  would be cleaner.

## Test coverage

- [ ] No tests for `AudioGraph` (reconcile/invalidate/reset: the most
  delicate part), `useGraphData.run`, `lib/history/useHistory`,
  `patch/storage`, `useKeyboardShortcuts` or the components. `AudioGraph`
  can be tested with a minimal Web Audio mock, or after extracting the diff
  logic into a pure function.
