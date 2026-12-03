---
name: cecile-module
description: Use when creating, scaffolding or changing a custom Cécile module - an npm package with the `cecile-module` keyword that patches load with `#import` (e.g. "make a Cécile module for X", "write a worklet/processor/sequencer/effect for Cécile", "publish a module"). Covers the package manifest, an AudioWorkletProcessor written in TypeScript and bundled to one file, tests that run the bundle the way Cécile does, the localhost dev loop and publishing.
---

# Creating a Cécile module

A module is an npm package; patches use it with `#import <package> as <alias>`. The format
is described in Cécile's `docs/publishing.md` ("Publishing a module"): read it first if it's
in reach, it's the authority. This skill is the recipe for building one well, and its
`templates/` folder has the files to start from.

There are two kinds:

- **worklet**: your own DSP, an `AudioWorkletProcessor`. Most modules, and most of this skill.
- **abstraction**: a group built from existing modules, written in the Cécile language (the
  body of a group definition, with `inlet`s and `outlet`s). No code: a `package.json` with
  `"kind": "abstraction"` and `"main"` pointing to a text file is all it takes. No `#import`
  or other `#` commands in it, and no `?`.

## 1. Ask before writing

Check that you understand the musical or DSP idea, explain it back in a line or two, then
ask (in one batch, with a recommended default for each) whatever the request leaves open:

- **npm package name, and the scope or user to publish under.** Never guess it, nor the
  GitHub user/repo for `repository`: ask. If they don't have one yet, leave
  `repository` out and say so.
- **Inlets and outlets**: which signal inputs (clock, reset, audio...) and outputs. Offer
  useful extras (an inverted or end-of-cycle output, a reset input...) but don't add them
  unasked.
- **Output semantics** for anything gate-like: pass the incoming clock through (keeps its
  pulse width, usually best), a fixed-length trigger, or a gate for the whole step.
- **Params**: patchable knobs (`type: "input"`, `dataType: "number"`, recommended) or fixed
  ones (`type: "param"`); ranges and defaults; string/option params if any; for times,
  frequencies and pitches a `unit` (`ms`, `s`, `hz`, `bpm`, `midi`) so users can write
  `40ms` or `C4` (see docs/publishing.md).
- **Where the project goes** (a sibling folder named after the package, by default) and
  whether to `git init` it.
- TypeScript + a one-file bundle (the templates) is the default. Plain JS in a single
  hand-written file also works, with no build step.

## 2. Scaffold from `templates/`

Copy the templates into the new folder, then replace every `{{...}}` placeholder, rename
`ModuleProcessor` and `'my-module'` in `src/processor.ts`, and replace the example params
(`amount`, `mode`) with the module's own:

| Template | Becomes |
|----------|---------|
| `package.json` | The manifest: name, description, `repository`, `cecile` field with `processor`, `category` and `params`. |
| `tsconfig.json`, `gitignore` (→ `.gitignore`) | As is. |
| `src/worklet.d.ts` | As is: types for the audio thread, which the DOM lib lacks. |
| `src/processor.ts` | The `AudioWorkletProcessor` glue: reads inputs/params per sample, writes outputs. |
| `src/processor.test.ts` | Runs the built bundle like Cécile does. Keep the generic tests, add the module's own. |
| `scripts/dev.ts` | As is: the localhost dev loop (`bun run dev`). |
| `README.md` | Shown on Cécile's Libraries page: what it does, an example patch, inlets, outlets, development. |

Then `bun install`. Don't add a LICENSE without asking which one.

Put the actual logic (the algorithm, the state machine) in its own pure module, such as
`src/<module>.ts`, with no audio-thread globals, and test it directly in
`src/<module>.test.ts`. `processor.ts` stays a thin loop over samples. It is the only file
that knows about `inputs`/`outputs`/`parameters`.

## 3. Rules the code must follow

From Cécile's module contract (see `docs/publishing.md`):

- **`processor` in the manifest == the name passed to `registerProcessor`.** Cécile prefixes
  it with `package@version`, so pick a plain short name.
- **Don't declare `parameterDescriptors`.** Cécile declares one per number param from the
  manifest. A number param's value is the knob value plus whatever is patched into it, and
  arrives at audio rate: read sample `i` as `p.length > 1 ? p[i] : p[0]`.
- **String params** arrive through an `onParam(name, value)` method, once at start and on
  every change.
- **Signal inlets/outlets** are the processor's `inputs`/`outputs`, in manifest order. A
  disconnected input is an empty array: read `inputs[k]?.[0]?.[i] ?? 0`. Write every
  channel of each output.
- **Name the main inlet `input` and the main outlet `output`**: `a > yourmodule > b` uses
  those when no inlet/outlet is named (`a > fold{ $yourmodule` picks another). Param names:
  letters, digits, `_`, `-`, not starting with a digit.
- **`category`**: `Sources`, `Processors` (default), `Control`, `MIDI` or `Output`.
- **Return `true` from `process`**: Cécile stops it when the node is deleted.
- **One self-contained file**: `main` is loaded from a `blob:` URL, so no runtime `import`
  of other files and no top-level `export` in the bundle (`bun build` of one entry gives
  this; the template test checks it).
- **The audio thread has no DOM, network or storage.** An exception in `process` silences
  the module, an endless loop stops all audio, unbounded allocation crashes the tab, and
  Cécile then offers users to block the module. So: no allocation in the per-sample loop
  (allocate on rare events, like a param change, at most), guard every loop bound, handle
  NaN and out-of-range params (round, clamp, `|| fallback`).

Conventions for control signals in Cécile:

- **Gates and clocks are 0/1 signals.** Detect a rising edge as crossing 0.5 (`x > 0.5`
  now, not before), keeping the previous state across blocks.
- **Read step-like params on events** (on the clock edge, not every sample), so modulating
  them never cuts a gate in half. Round counts to integers and clamp them to the manifest's
  range.
- On simultaneous events, decide the order explicitly (e.g. reset before clock) and test
  it.

## 4. Test

- **Pure logic**: known values (from a paper, a reference table...), every combination of
  small parameter ranges for invariants, edge cases (zero, max, negative, NaN, a param
  shrinking mid-cycle).
- **The bundle** (`src/processor.test.ts`): builds, evaluates `dist/processor.js` with fake
  `AudioWorkletProcessor`/`registerProcessor` the way Cécile does, checks the registered
  name matches the manifest, runs a few blocks: outputs on every channel, state kept across
  blocks, disconnected inputs.
- `bun run typecheck && bun test`, all green before saying it works.

If Cécile's source is in reach (`src/lib/modules/` of the Cécile frontend), also run the
manifest through its `parseManifest` and the bundle through its `prelude()`: that's exactly
what the app does.

## 5. Try it in Cécile

`bun run dev` rebuilds on every change and serves the module on localhost, on the first
port from 5174 that is free on both `127.0.0.1` and `::1` (`PORT=…` forces one), and prints
the `#import` to type. Listening on both matters: browsers resolve `localhost` to `::1`
first, so a server on only one of them can be shadowed by another module's server on the
other, and the import would silently load the wrong module. In Cécile:

```
#import http://localhost:5174 as <alias>
```

Run the same `#import` again after a change: the nodes using it are rebuilt with the new
code. New `params` only show on new nodes. Works from Chrome and Firefox. Safari won't let
an https page read `http://localhost`.

Example commands in the README must be valid Cécile syntax. If the `cecile-command-syntax`
skill is available, use it; otherwise check them against Cécile's `docs/language.md`.

## 6. Publish

Only when the user asks. `prepublishOnly` typechecks, tests and builds, so `dist/` is never
committed: Cécile fetches modules from npm through jsDelivr/unpkg, not from git.

```
npm publish --access public      # a release; versions are immutable
npm publish --tag next           # a pre-release, imported with #import <package>@next
```

Don't commit, create remotes or publish without being asked.
