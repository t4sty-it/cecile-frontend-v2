# {{module}}

{{What it does, in a paragraph: the idea, and a reference if it comes from one.}}

```
#import {{package}} as {{alias}}
{{a short patch using it, checked against Cécile's syntax}}
```

## Inlets

| Name | What it does |
|------|--------------|
| `input` | {{...}} |

## Outlets

| Name | What it does |
|------|--------------|
| `output` | {{...}} |

## Development

```
bun install
bun run dev       # rebuilds on change and serves the module on localhost, from port 5174
bun test          # the logic, and the built processor run as Cécile runs it
bun run build     # src/ → dist/processor.js, the single file Cécile loads
npm publish --access public   # typechecks, tests and builds first
```

With `bun run dev` running, `#import http://localhost:5174 as {{alias}}` in Cécile loads
the local build; run the import again after a change to reload it. If 5174 is taken, e.g.
by another module's dev server, it picks the next free port and prints the `#import` to use
(`PORT=…` forces one). `dist/` isn't committed: Cécile fetches modules from npm.
