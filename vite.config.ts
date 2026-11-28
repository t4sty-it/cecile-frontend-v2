import { defineConfig, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { markdown } from './plugins/markdown.ts'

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

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    markdown({ base: '/graph/docs' }),
    csp(),
  ],
  resolve: {
    tsconfigPaths: true,
  },
})
