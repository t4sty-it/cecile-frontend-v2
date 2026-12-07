# GitHub sign-in (Serverless Function)

Publishing a patch to the showcase writes to the user's GitHub account with a
token from GitHub's OAuth web flow. A static site can do all of that flow
except one step: trading the `code` GitHub hands back for a token takes the
OAuth app's **client secret**. This Terraform deploys a Scaleway Serverless
Function that does that step and nothing else.

```
editor ── popup ──▶ github.com/login/oauth/authorize
                         │ redirect with ?code&state
                         ▼
               /oauth/github (popup) ── BroadcastChannel ──▶ editor
                                                               │ POST { code }
                                                               ▼
                                          this function ──▶ github.com/login/oauth/access_token
                                                               │ { token }
                                                               ▼
                                                  editor (localStorage)
```

The code is in `functions/github-oauth/` (`exchange.ts`, tested with
`bun test`; `handler.ts` adapts it to the function runtime). In development
the Vite dev server serves the same `exchange` at `/api/github-token`
(`plugins/githubOAuth.ts`), so none of this is needed to work locally: see
"Developing" below.

## The two OAuth apps

GitHub OAuth apps take a single callback URL, so development and production
use one each (https://github.com/settings/developers → OAuth Apps):

| | Homepage | Authorization callback URL |
|---|---|---|
| development | `http://localhost:5173` | `http://localhost:5173/oauth/github` |
| production | `https://cecile.t4sty.it` | `https://cecile.t4sty.it/oauth/github` |

Client IDs aren't secret and are committed: `env/.env.development` and
`env/.env.production`, as `VITE_GITHUB_CLIENT_ID` (in `env/`, not the root: `bun run`
loads root `.env` files by itself, and Vite would bundle their values into any
build). Client secrets are:

- development: `GITHUB_CLIENT_SECRET=...` in `env/.env.local` (gitignored, never
  `VITE_`-prefixed so Vite never bundles it);
- production: `github_client_secret` in this module's `terraform.tfvars`
  (gitignored), stored as a secret env var of the function. It also ends up in
  `terraform.tfstate`, which is gitignored and stays local.

## Developing

1. Put the development app's secret in `env/.env.local`.
2. `bun run dev`, open http://localhost:5173/graph, save dialog → Publish.

## Deploying

```sh
bun run build:oauth                        # functions/github-oauth/dist
cp terraform.tfvars.example terraform.tfvars  # then fill it in
terraform init
terraform apply
terraform output token_url
```

Then set `VITE_GITHUB_TOKEN_URL` in `env/.env.production` to that URL and
`bun run deploy`. Rerun `bun run build:oauth` before any later `apply`: the
archive zips whatever `dist/` holds, and a changed hash redeploys.

Notes:

- **The bundle is ESM, with a `package.json` saying `"type": "module"`.**
  The runtime loads the handler with `import()`, which can't see the named
  exports of a CJS bundle from `bun build` (they're getters Node's static
  analysis misses): with CJS every request failed with `handler is not a
  function: handle`. `build:oauth` writes that `package.json`; it ships in
  the zip.
- **CORS is the guard.** Only `allowed_origins` get CORS headers, and requests
  from any other origin are refused outright, so no other site can turn codes
  into tokens through this function (the code is single-use and bound to the
  app anyway).
- **Scaled to zero.** A cold start adds a second or so to signing in; sign-ins
  are rare, so it isn't worth paying for a warm instance.
