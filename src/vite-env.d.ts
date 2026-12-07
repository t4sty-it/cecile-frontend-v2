/// <reference types="vite/client" />
// compiled to an HTML string by plugins/markdown.ts
declare module '*.md' {
  const html: string
  export default html
}

interface ImportMetaEnv {
  // the GitHub OAuth app's, see lib/showcase/oauth.ts
  readonly VITE_GITHUB_CLIENT_ID?: string
  // where the sign-in code becomes a token: functions/github-oauth
  readonly VITE_GITHUB_TOKEN_URL?: string
}
