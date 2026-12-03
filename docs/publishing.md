# Publishing a module

Anyone can make a module for Cécile without touching its code: a module is an npm package,
and patches use it with [`#import`](language.md#importing-modules). Nobody reviews modules
before they're listed: the [Libraries page](language.md#importing-modules) shows every package
with the `cecile-module` keyword, ranked by downloads and GitHub stars.

A module is one of two kinds:

- an **abstraction**: a group made of existing modules, written in the Cécile language;
- a **worklet**: your own audio processing code, an
  [`AudioWorkletProcessor`](https://developer.mozilla.org/docs/Web/API/AudioWorkletProcessor).

## Starting from the template

For a worklet, [create-cecile-module](https://www.npmjs.com/package/create-cecile-module)
sets up a package with everything below already in place. It needs
[Bun](https://bun.sh):

```
bun create cecile-module cecile-wavefolder
```

It asks for your npm scope and GitHub account. Pass `--scope=@alice --github=alice` to skip
the questions, or leave either one empty for none: an unscoped package, or no `repository`
(and so no star count). The folder name is the module's name. With `cecile-wavefolder` (or
`wavefolder`), scope `@alice` and account `alice`:

- the package is `@alice/cecile-wavefolder`;
- the `processor` is `wavefolder`;
- the `repository` is `github.com/alice/cecile-wavefolder`.

It then installs the dependencies and makes the first commit.

The new module is a working example: `scale`, which outputs `input * amount + offset`. To make
it yours:

1. In `package.json`, write the `description`, the `keywords`, the `category` and the
   [`params`](#params).
2. Put the module's logic in `src/module.ts`, one sample at a time, with its tests. It doesn't
   use AudioWorklet globals, so `bun test` runs it directly.
3. In `src/processor.ts`, read the inputs and params and write the outputs. Leave the generic
   tests in `src/processor.test.ts` as they are, and add the module's own tests below them.
   The generic ones run the built bundle the way Cécile does, and check it against the
   manifest.
4. Rewrite `README.md`, which the Libraries page shows: what the module does, an example patch,
   its inlets and outlets.

While you work, `bun run dev` rebuilds the module on every change under `src/` and
[serves it locally](#trying-it-locally). If port 5174 is taken, for example by another module's
dev server, it uses the next free one. It prints the `#import` line to use.

`npm publish` typechecks, tests and builds `dist/processor.js` before publishing. The template
comes without CI: add a workflow to your repository if you want one.

## The package

Any npm package works, as long as its `package.json` has the `cecile-module` keyword and a
`cecile` field describing the module:

```json
{
  "name": "@alice/wavefolder",
  "version": "1.0.0",
  "description": "A wavefolder",
  "keywords": ["cecile-module"],
  "repository": "github:alice/wavefolder",
  "cecile": {
    "api": 1,
    "kind": "worklet",
    "main": "processor.js",
    "processor": "wavefolder",
    "category": "Processors",
    "params": [
      { "name": "input", "type": "input", "dataType": "signal" },
      { "name": "fold", "type": "input", "dataType": "number", "value": 2, "min": 1, "max": 10 },
      { "name": "output", "type": "output", "dataType": "signal" }
    ]
  }
}
```

| Field | Meaning |
|-------|---------|
| `api` | The version of this format: `1`. |
| `kind` | `"abstraction"` or `"worklet"`. |
| `main` | The file with the module, relative to the package root. |
| `processor` | Worklets only: the name your file passes to `registerProcessor`. |
| `category` | Worklets only: where it's listed in the command palette: `Sources`, `Processors` (default), `Control`, `MIDI` or `Output`. |
| `params` | Worklets only: its inlets, outlets and knobs, see [Params](#params). |

The package's `README.md` is shown on the Libraries page, and a `repository` on GitHub
gets the module its star count. Then:

```
npm publish --access public
```

npm versions can't change once published, which is what lets a patch pin the exact version it
was made with. To try a version before releasing it, publish it under a tag
(`npm publish --tag next`) and import it with `#import @alice/wavefolder@next`.

## Trying it locally

While you work on a module, Cécile can load it from your machine instead of npm: serve the
package's folder over HTTP and import it by URL, with an alias:

```
#import http://localhost:5174 as wf
```

Cécile fetches `package.json` and the `main` file from that URL, never cached. Run the same
`#import` again after a change: the nodes using it are rebuilt with the new code, keeping
their wires and values (changes to `params` show on new nodes only). Only `localhost`,
`127.0.0.1` and `[::1]` URLs are accepted.

`localhost` stands for both `127.0.0.1` and `::1`, and browsers try `::1` first: have your
server listen on both, or another server on the same port can answer instead of yours.
The server must allow other origins to read the files (`Access-Control-Allow-Origin: *`) and,
for Chrome, answer its preflight with `Access-Control-Allow-Private-Network: true`. Safari
doesn't let an `https` page read from `http://localhost`: use another browser, or run Cécile
locally too.

A patch saved with a local module records the code it had. Opening it later loads the module
again from the same URL; if the code has changed since, its nodes stay silent placeholders
until you import it again.

## Abstractions

`main` is a Cécile program: the body of a group, as you would write it between the
parentheses of a [group definition](language.md#defining-a-group). It can use every built-in
module, `inlet`s and `outlet`s for its pins, and its own local definitions:

```
lfo := ( oscillator @frequency=0.2 > gain @gain=200 > outlet )
oscillator:vco > filter > outlet
lfo > frequency{ $oscillator:vco
```

`#import` and other meta commands aren't allowed in a module (so an abstraction can't use
another published module yet), nor is `?`.

## Worklets

`main` is a single, self-contained JavaScript module that runs in the browser's audio thread.
Bundle it into one file if it has dependencies: it's loaded from a `blob:` URL, so relative
`import`s can't be resolved, and Cécile's Content Security Policy blocks `import`s from other
servers. Write a processor as usual and register it under the `processor` name of the
manifest:

```js
class Wavefolder extends AudioWorkletProcessor {
  process(inputs, outputs, parameters) {
    const input = inputs[0]
    const output = outputs[0]
    const fold = parameters.fold
    for (let ch = 0; ch < output.length; ch++) {
      for (let i = 0; i < output[ch].length; i++) {
        const x = (input[ch]?.[i] ?? 0) * (fold.length > 1 ? fold[i] : fold[0])
        output[ch][i] = Math.sin(x)
      }
    }
    return true
  }
}

registerProcessor('wavefolder', Wavefolder)
```

Cécile adds a few things to your class, so you don't have to:

- **Number params** become `AudioParam`s of the processor, under their names, at audio rate
  (`parameters.fold`). Don't declare `parameterDescriptors`: Cécile declares them from the
  manifest. A number param's value is the knob value plus whatever is patched into it.
- **String params** reach the processor through an `onParam(name, value)` method, if your class
  has one, once when it starts and on every change.
- **Signal inlets and outlets** are the processor's inputs and outputs, in the order of the
  manifest.
- When the node is deleted, `process` stops being called. Return `true` from `process` to keep
  running until then.
- The name you pass to `registerProcessor` is prefixed with your package and version, so it
  can't clash with other modules, or with other versions of yours.

### Params

Each entry of `params` is one row of the module:

| `type` | `dataType` | What it is |
|--------|------------|------------|
| `input` | `signal` | An inlet. |
| `output` | `signal` | An outlet. |
| `input` | `number` | A knob that can also be patched. |
| `param` | `number` | A knob that can't be patched. |
| `param` | `string` | A text field, or a dropdown with `options`: `[{ "value": "sin", "label": "Sine" }]`. |

Numbers take an optional `value` (the default, else 0), `min` and `max`, and an optional
`unit`: the one your processor expects the number in, among `ms`, `s`, `hz`, `bpm` and `midi`
(note numbers). Values written with a unit (`40ms`, `C4`, `120bpm`) are converted into it, see
[Units](language.md#units); without a `unit`, users' values reach you as written. The unit
only applies to the knob value, not to signals patched into the param. Name the main inlet
`input` and the main outlet `output`: connectors use those names when no inlet or outlet is
given. Names follow the language's rules: letters, digits, `_` and `-`, not starting with a
digit.

### What your code can and can't do

The audio thread has no access to the page, the network or storage: a worklet can only
process audio. It can still break things: an error thrown in `process` silences the module,
an endless loop stops all audio, and allocating too much memory crashes the tab. Cécile
notices each of these, tells the user which module did it, and offers to **block** it. Test
your module with a few instances, and on the edge values of its params, before publishing.
