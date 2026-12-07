import { Plugin } from 'vite'
import { exchange, ExchangeConfig } from '../functions/github-oauth/exchange.ts'

// In development, the dev server stands in for the Scaleway function: it
// trades GitHub's code for a token at `path`, with the client secret from
// env/.env.local (GITHUB_CLIENT_SECRET, never VITE_-prefixed, so never bundled).
export const githubOAuth = (path: string, config: ExchangeConfig): Plugin => ({
  name: 'github-oauth',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use(path, (req, res) => {
      if (req.method != 'POST') {
        res.statusCode = 405
        res.end()
        return
      }
      let body = ''
      req.on('data', chunk => { body += chunk })
      req.on('end', async () => {
        const result = await exchange(body, config)
        res.statusCode = result.status
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result.body))
      })
    })
  },
})
