# Cécile

**A modular synth in your browser that you can patch by typing.**

Cécile is a web-based modular synthesizer editor inspired by [Pure Data](https://puredata.info/).
You place audio modules on a canvas and wire them together, like in any patcher. You can also
skip the mouse: a small command language lets you create, select and connect modules by typing
short commands into a console.

```cecile
osc > f > g > out
```

That one line creates an oscillator, a filter, a gain and an output, and wires them in series.

**Try it live → [cecile.t4sty.it](https://cecile.t4sty.it)**

![Cécile screenshot](docs/readme-screenshot.png)

## Features

- **Patch by typing.** A compact, fuzzy-matched command language for building patches quickly.
- **Patch by hand.** Drag wires between inlets and outlets, rubber-band select nodes and move them around.
- **Real Web Audio.** Every module is backed by Web Audio API nodes or `AudioWorklet`s, and edits are applied live.
- **MIDI in.** MIDI input modules plus one-key **MIDI learn**.

## Getting started with Cécile lang

Press <kbd>Space</kbd> to focus the command line, type a command and hit <kbd>Enter</kbd>.

### Your first patch

```cecile
oscillator > filter > gain > out
```

**Every module name can be abbreviated.** Names are fuzzy-matched, so this does the same thing:

```cecile
osc > f > g > out
```

### Setting parameters

Add `@name=value` after a module:

```cecile
osc @shape=sawtooth @frequency=110 > f @frequency=800 @q=8 > g @gain=0.2 > out
```

Parameter names, and values when they are strings, are also fuzzy-matched, so you can write also

```cecile
osc @s=saw @f=110 > f @f=800 @q=8 > g @g=0.2 > out
```

### Creating many modules at once

Prefix a module with `<count>*`. Inside a parameter expression, `n` is the module's 1-based
position in the batch (`z` is the 0-based one and `r` is a random number). Expressions support
`+ - * / ^` and parentheses. This makes a four-partial additive organ:

```cecile
4*osc @frequency=110*n > g @gain=0.1 > out
```

### Labels, selectors and specific inlets

Give a module a label with `:label`. Use `$name` to select modules that **already exist**
instead of creating new ones. Write `inlet{` after a connector to target an input other than
the default one (or `}outlet` before it to pick an output):

```cecile
osc:lfo @frequency=0.5 @gain=400 > freq{ $f
```

This adds a slow LFO and routes it into the existing filter's cutoff frequency.

### A small generative patch

Commands can span several lines (<kbd>Shift</kbd>+<kbd>Enter</kbd> starts a new one). The lines
run in order, so `$sh` refers to the sample & hold created on the first line:

```cecile
noise > g:range @gain=12 > sh
clock @bpm=240 > trigger{ $sh
$sh > q @scale=pentatonic > frequency{ osc > g:vca @gain=0.2 > out
```

A clock samples random values, which are quantized to a pentatonic scale and used to play an
oscillator (the quantizer's main output is already in Hz; its `note` outlet gives the MIDI note).

### Connectors

| Connector | Meaning |
|-----------|---------|
| `>`, `<`  | connect every module on the left to every module on the right |
| `=`       | connect modules pairwise, one-to-one (`2*osc = 2*g`) |

📖 **The full syntax (connectors, inlet/outlet targeting, expressions, selectors and more) is
documented in the [Cécile language reference](docs/language.md).**

## Modules

Cécile has oscillators, noise, filters, gains, delays, envelopes, a clock, sample & hold, a
scale quantizer, MIDI-note-to-frequency conversion and a set of MIDI input modules. See the
**[module reference](docs/modules.md)** for the full list and what each one does.

## MIDI learn

You don't need to remember which MIDI module to use. Press <kbd>m</kbd> (or pick **MIDI
learn** in the menu at the top right), then move a control on your MIDI device. Cécile works
out what kind of message it received and places the matching module under your mouse cursor, with `device`, `channel`
and (for CCs) the `cc` number already filled in:

| You touch… | You get… |
|------------|----------|
| a key | `midi-keyboard-in` |
| a knob / fader (CC) | `midi-cc-in` with its `cc` number |
| the pitch wheel | `midi-pitch-in` |
| aftertouch | `midi-aftertouch-in` / `midi-poly-aftertouch-in` |
| a program change | `midi-pc-in` |
| a system message | `midi-sys-message-in` |

MIDI requires a browser that supports the [Web MIDI API](https://caniuse.com/midi), and you'll
be asked for permission the first time.

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| <kbd>Space</kbd> | Focus the command console |
| <kbd>m</kbd> | Start MIDI learn |
| <kbd>l</kbd> | Open the Libraries page (modules published by others) |
| <kbd>p</kbd> | Open the command palette |
| <kbd>n</kbd> | Start a new, empty patch (asks first if the current one isn't empty) |
| <kbd>s</kbd> / <kbd>o</kbd> | Save the patch / load a patch (in the browser or as a `.json` file) |
| <kbd>g</kbd> / <kbd>Shift</kbd>+<kbd>g</kbd> | Group the selection / ungroup the selected groups |
| <kbd>a</kbd> / <kbd>Shift</kbd>+<kbd>a</kbd> | Select all / clear the selection |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Delete the selection |
| <kbd>Ctrl</kbd>+<kbd>c</kbd> / <kbd>Ctrl</kbd>+<kbd>v</kbd> | Copy the selection / paste it under the cursor (<kbd>⌘</kbd> on macOS) |
| <kbd>Ctrl</kbd>+<kbd>z</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>z</kbd> | Undo / redo (<kbd>⌘</kbd> on macOS) |
| <kbd>Enter</kbd> | Run the command in the console |
| <kbd>Shift</kbd>+<kbd>Enter</kbd> | New line in the console |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Browse the command history (from the first / last line) |

The palette, new, save, load, MIDI learn and Libraries are also in the menu at the top right. See
[Shortcuts](docs/shortcuts.md) for the full list, including mouse gestures.

## Development

Cécile is built with React, TypeScript and Vite, and uses [bun](https://bun.sh) as package manager
and test runner. The command language grammar is written with [Peggy](https://peggyjs.org/).

### Prerequisites

- [bun](https://bun.sh). If you use Nix, `nix-shell` drops you into a shell with everything you need.

### Install & run

```sh
bun install
bun run dev        # start the dev server at http://localhost:5173
```

Audio starts after your first click on the page, because browsers block autoplay.

### Other scripts

```sh
bun test           # run the test suite
bun run lint       # ESLint (zero warnings allowed)
bun run build      # typecheck + production build into dist/
bun run preview    # serve the production build locally
bun run parser     # regenerate src/lib/lang/parser.ts from grammar.pegjs
```

If you edit `src/lib/lang/grammar.pegjs`, run `bun run parser` afterwards. The generated parser
is checked in and should not be edited by hand.

### Project layout

```
src/
├── lib/lang/          # grammar.pegjs, generated parser, and exec.ts (AST → graph changes)
├── lib/commands/      # module definitions (node/nodes/*) and meta commands
├── lib/audio_graph/   # reconciles the patch graph with the live Web Audio graph
├── lib/midi/          # MIDI parsing and MIDI-learn logic
├── data/              # plain, serializable Node / Param / Edge / Graph model
├── components/        # canvas (AppGraph), console input, top-right menu, …
└── screens/           # splash and graph editor pages
docs/                  # language and module reference (also shown in the app)
plugins/               # Vite plugin compiling README.md and docs/*.md to HTML
infra/                 # Terraform for the hosting / CDN setup
```

### Adding a module

Each module lives in `src/lib/commands/node/nodes/` and exports a `Node` with two parts:
`params()` describes its inlets, outlets and parameters, and `build(audioContext)` returns the
audio node that implements it. Register the module in `nodes/index.ts` and it will appear in
the console's autocomplete. Look at `gain.ts` for a minimal example, or `clip/` for one that
uses an `AudioWorklet`. Remember to document it in [`docs/modules.md`](docs/modules.md).

Modules don't have to be part of this repository: anyone can publish one on npm, and patches
use it with [`#import`](docs/language.md#importing-modules). The quickest way to start a
worklet module is [create-cecile-module](https://www.npmjs.com/package/create-cecile-module):

```
bun create cecile-module cecile-wavefolder
```

It makes a working module, built with Bun, that you then make your own. It comes with:

- a dev server: `bun run dev` serves it to Cécile for `#import http://localhost:5174 as …`, and
  rebuilds it on every change;
- tests that run the built processor the way Cécile does;
- `npm publish`, set up to typecheck, test and build first.

See [Publishing a module](docs/publishing.md#starting-from-the-template) for what to change,
the manifest, and what a worklet can do.

### Documentation

The <kbd>?</kbd> button in the editor shows this README and the pages in `docs/`. They are
compiled to HTML at build time by a small Vite plugin (`plugins/markdown.ts`), and every
`docs/<page>.md` becomes a page automatically. Write links as ordinary relative markdown links
(`docs/language.md`, `modules.md#midi-input`): they work when browsing the repository, and the
plugin rewrites them to in-app routes. Tag runnable Cécile snippets as ` ```cecile ` blocks:
in the app they get a "Try it" button that loads them into the console.

## Known issues

- **Password manager extensions slow down dragging.** KeePassXC-Browser can mistake the
  parameter fields of modules for one-time-code fields and attach a "Fill TOTP from KeePassXC"
  button to each of them, notably after pasting modules; repositioning those buttons makes
  dragging sluggish. Turn off the TOTP field icons in the extension's settings, or disable the
  extension for this site.

## Contributing

Issues and pull requests are welcome! Before opening a PR, please make sure that `bun test`,
`bun run lint` and `bun run build` all pass.
