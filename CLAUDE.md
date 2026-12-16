# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Cécile is a web-based modular synth editor, inspired by Pure Data: you place audio nodes on a canvas and patch them together. Uniquely, it has a small custom command language (parsed with a Peggy/PEG.js grammar) that lets you create, select, and connect nodes with short text commands typed into a console input, instead of only dragging wires by hand.

## Commands

Package manager is **bun** (see `bun.lockb`, `shell.nix` provides `bun` + `node` + `curl`; `node` must be present, or bun runs Vite itself and reports a Node version Vite rejects).

- `bun install` — install deps
- `bun run dev` — start Vite dev server
- `bun run build` — typecheck (`tsc`) then `vite build`
- `bun run lint` — ESLint (flat config in `eslint.config.js`) over all `.ts`/`.tsx` files (zero warnings allowed)
- `bun run lint:watch` — `scripts/lint-watch.ts`: re-runs ESLint on every `.ts`/`.tsx` change under `src/`, wrapping each run in `lint: started` / `lint: finished` lines. The `bun: lint watch` task in `.vscode/tasks.json` starts it on folder open and feeds the Problems panel through a background problem matcher (`base: "$eslint-stylish"` + `background.activeOnStart`/`beginsPattern`/`endsPattern` keyed on those lines — the property is `activeOnStart`, not `activeAtBeginning`). The ESLint extension alone only lints open files.
- `bun test` — run all `*.test.ts` tests (uses `bun:test`, not vitest/jest)
- `bun test src/lib/lang/exec.test.ts` — run a single test file
- `bun run parser` — regenerate `src/lib/lang/parser.ts` from `src/lib/lang/grammar.pegjs` (must be re-run after editing the grammar; the generated parser is checked in)
- `bun run build:oauth` — bundles the GitHub sign-in function (`functions/github-oauth/`) to `dist/handler.js`, which `infra/github-oauth` zips and deploys
- `bun run deploy` — builds and syncs `dist/` to a Scaleway bucket via the S3 REST API using plain `curl --aws-sigv4` (`scripts/deploy.sh`); needs `SCW_ACCESS_KEY`/`SCW_SECRET_KEY` in the env or a gitignored `.deploy.local`

Path alias `@/*` maps to `src/*` (see `tsconfig.json`; Vite resolves it natively via `resolve.tsconfigPaths`).

## Architecture

### The command language pipeline

This is the core feature of the app and spans several files under `src/lib/lang/`:

1. **`grammar.pegjs`** — Peggy grammar defining the language syntax, compiled to `parser.ts` (do not hand-edit `parser.ts`; edit the grammar and run `bun run parser`).
2. **`exec.ts`** — walks the parsed AST and turns it into graph mutations. The input is a program of newline-separated commands (start rule `Program`); lines run sequentially, each one SELECTing against the graph plus the diff of the lines above it, and each line placed below the previous one. Within a line, a command is a sequence of terms separated by connectors, evaluated left to right as **SELECT → CREATE → CONNECT**. The whole program yields one diff, so a failing line applies nothing. The grammar's `_` whitespace rule deliberately excludes newlines.

Language shape (see the grammar for the authoritative syntax):
- **Creator**: `<count>* <nodeType>[:label]` — e.g. `3*oscillator:lfo` creates 3 oscillator nodes labeled "lfo".
- **Selector**: `$<nodeType>[:label]` — selects existing nodes matching a fuzzy name/label match instead of creating new ones.
- **Connector**: `<`, `=`, `>` between two terms, meaning many-to-one / one-to-one / one-to-many respectively, e.g. `osc > gain` or `osc = gain`. An optional `label{` / `}label` around the connector targets a specific inlet/outlet (param) by fuzzy name instead of the default `input`/`output`.
- **Params**: `@name=expr` after a term sets a node's param, e.g. `osc @frequency=440`. Param expressions support `+ - * / ^`, parens, and the special variables `n`/`z` (1-indexed / 0-indexed position within a batch of created nodes) and `r` (random), plus symbol values for string/option params.
- **Definitions**: `name(a, b) := ( ... )` makes a group template, instantiated as `name(osc@shape=saw, 220)`. Arguments are modules or values, resolved where they're written (lexical scoping, see `Scope` in `exec.ts`) and only matched by their full name; `$a` selects the nodes created from argument `a`, `@a=` sets it by name.
- **Meta commands**: `#name arg1 arg2` dispatch to a separate registry (`src/lib/commands/meta/`) instead of the graph (e.g. `#log`), and don't produce graph nodes.
- Appending `?` to any command is parsed as a help request (`action: 'help'`) — not yet implemented: `exec.ts` throws a `CommandError` for it.

Node/param matching for selectors and param assignment uses fuzzy matching (`src/utils/fuzzyFind.ts`), not exact string matching — this is intentional so short/abbreviated commands work.

### Data model: immutable graph + "IdSet" helper

The domain model (`src/data/{Node,Param,Edge,Graph,Point}.ts`) is plain, serializable data — nodes/params/edges are identified by string `id`s, params reference their owning node via `parentId`, and edges connect params (`src`/`dst`), not nodes directly (so wires connect to specific inlets/outlets). In `data/Edge` they hold `ParamRef`s, copies of only the fields that never change (id, parentId, name, type): read values from the params; in `lib/graph` and saved patches they are param ids.

`src/lib/set/` implements a small `Record<id, {id, _value}>`-backed `IdSet` abstraction (named so it does not shadow the built-in `Set`) with `union`/`subtract`/`innerJoin`/`filter`, used everywhere graphs are diffed (e.g. reconciling which audio nodes to create/destroy). `src/lib/graph/` builds on top of `IdSet` to represent a `{nodes, params, edges}` triple generically (used by the language layer), which is distinct from `src/data/Graph.ts`'s `Graph` class (a plain-array, UI-facing version used for rendering/layout — has helpers like `inputParams`/`outputParams`/`edgeSrcPos`).

Command execution flow (`src/hooks/useGraphData.ts`): the current UI graph is turned into a `lib/graph` `Graph`, `exec()` produces a *diff* graph from the command, and the diff is unioned back into the UI state (nodes/params/edges are all plain React state arrays).

### Node definitions and audio rendering

Each node type (`src/lib/commands/node/nodes/*`) exports a `Node` (`{params, build}`, see `src/lib/commands/node/node.ts`): `params()` describes the UI-facing param list (name, dataType, options, default value), and `build(actx)` constructs a `CustomAudioNode` (`src/lib/commands/node/custom.ts`) — a `GainNode` subclass wrapping real Web Audio API nodes, exposing a `params` map of `AudioParam`/`AudioNode`/custom `AudioValue` getters-setters that the audio graph reconciler writes into. Some nodes (`ahr`, `clip`, `noise`) use `AudioWorkletNode`s with a companion `*_processor.ts` file loaded via `createWorkletNode` (`src/lib/commands/node/worklet.ts`).

`src/lib/audio_graph/AudioGraph.ts` is the bridge from the plain-data graph to the live Web Audio graph: `reconcile(graph)` diffs the previous vs. new node/param/edge sets (again via `lib/set`) and calls `connect`/`disconnect`/`setValueAtTime` only on what changed. It's driven from `useAudioGraph` + a `useEffect` in `screens/graph/index.tsx` that re-reconciles whenever nodes/params/edges change. The `AudioContext` is only created lazily on first user click (browser autoplay policy).

### UI layer

- `src/router.tsx` — two routes: `/` (splash) and `/graph` (the editor), the latter wrapped in `SelectionProvider`.
- `src/contexts/store.tsx` — a generic `makeStore(builder)` factory (context + provider + `use()` hook) used to build small stores like `SelectionContext` (currently-selected node ids, used for multi-node drag/move).
- `src/components/AppGraph/` — the canvas: renders nodes/edges, and owns mouse-driven interactions via two hooks: `useConnectionEvents` (dragging a wire between params) and `useSelectionEvents` (rubber-band multi-select).
- `src/components/DocsOverlay/` — in-app docs, opened with the "?" button at `/graph/docs[/:page]` (a child route rendered over the editor, so the patch state survives). `README.md` and `docs/*.md` are compiled to HTML strings at build time by `plugins/markdown.ts` (relative `.md` links → routes, images bundled, links to other files reduced to text, ` ```cecile ` blocks get a "Try it" button that loads them into `ConsoleInput` via the outlet context) and collected in `src/lib/docs.ts`.
- `src/components/ConsoleInput/` — the command-line input bar; shows fuzzy-matched autocomplete hints (against `lib/commands` node type names) and forwards submitted text to `execCommand`.
- `src/components/AppMenu/` — the top-right dropdown (command palette, save, load, MIDI learn); takes a list of `{label, icon, shortcut, onSelect}` items from `GraphPage`.
- `src/components/PatchDialog/` — save/load dialogs. `src/lib/patch/` serializes the history snapshot (`Patch`: graph + definitions) to a versioned, JSON-safe `SavedPatch` (edges as param ids, `File` values dropped) and validates on load; `storage.ts` keeps named patches in localStorage and handles file export/import. A patch saved or loaded from the browser is named in the hash too (`/graph#local:name`, `lib/patch/ref.ts`) and loads straight away, so a reload reopens it; the header shows its name.
- Sharing (`src/lib/showcase/`): a shared patch is a public GitHub repo with the `cecile-patch` topic and a root `patch.cecile.json`, one patch per repo. The editor url names it in the hash (`/graph#github:owner/repo`, `ref.ts`); `GraphPage` shows `OpenSharedDialog` for any hash patch that isn't the loaded one, which fetches it and lists what it downloads and opens (`lib/patch/describe.ts`) before loading. `ShowcaseOverlay` (`/graph/showcase`) lists the repos by stars and just sets the hash; `PublishSection` in the save dialog publishes (`github.ts`) with a token from signing in (`oauth.ts`): OAuth web flow in a popup, whose `/oauth/github` page passes the code back over a `BroadcastChannel`; the code→token exchange needs the client secret, so it runs server-side (`functions/github-oauth/`: a Scaleway function in production, `plugins/githubOAuth.ts` under `bun run dev`, secret in `env/.env.local`; env files live in `env/` because `bun run` auto-loads root ones and Vite would bundle their `VITE_` values). See `infra/github-oauth/README.md`.

### Infra

`infra/edge-services/` — Terraform for a Scaleway edge/CDN service in front of the deployed static site. `infra/github-oauth/` — Terraform for the Serverless Function doing the GitHub sign-in code exchange. `scripts/deploy.sh` builds and syncs `dist/` to Scaleway object storage (hashed assets cached forever, `index.html` never cached).
