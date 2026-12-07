import { defineConfig, loadEnv, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { markdown } from './plugins/markdown.ts'
import { githubOAuth } from './plugins/githubOAuth.ts'

// Scripts only from Cécile itself, and blob: for the modules it loads (see
// lib/modules/registry.ts). Worklets follow the page's policy, so this is what
// keeps a module's code from importing more code from any server: the
// AudioWorkletGlobalScope has no other way to reach the network. Built pages
// only: the dev server's React refresh needs an inline script.
const CSP = "script-src 'self' blob:; object-src 'none'; base-uri 'self'"

const csp = (): Plugin => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
})

// .env files live here, not in the root: `bun run` loads root ones into the
// environment of every script, so `bun run build` would bundle the
// development values (Vite takes VITE_ variables from the environment too)
const ENV_DIR = 'env'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // every variable, not only VITE_ ones: the dev server needs the secret
  const env = loadEnv(mode, ENV_DIR, '')
  return {
    envDir: ENV_DIR,
    plugins: [
      react(),
      markdown({ base: '/graph/docs' }),
      csp(),
      githubOAuth('/api/github-token', {
        clientId: env.VITE_GITHUB_CLIENT_ID ?? '',
        clientSecret: env.GITHUB_CLIENT_SECRET ?? '',
      }),
    ],
    resolve: {
      tsconfigPaths: true,
    },
  }
})
