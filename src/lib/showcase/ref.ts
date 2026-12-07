// Where a shared patch lives, written in the editor's url hash
// (`/graph#github:owner/repo`) so the url can be passed around. One patch per
// repository: see github.ts.
export type SharedRef = { provider: 'github', owner: string, repo: string }

// GitHub's own rules: owners are alphanumeric with single inner dashes, up to
// 39 characters; repositories letters, digits, `.`, `-` and `_`, up to 100
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/
const REPO = /^[A-Za-z0-9._-]{1,100}$/

export const isRepoName = (name: string) => REPO.test(name) && name != '.' && name != '..'

// accepts the hash with or without its `#`; undefined for anything else
export function parseSharedRef(hash: string): SharedRef | undefined {
  const match = hash.replace(/^#/, '').match(/^github:([^/]+)\/([^/]+)$/)
  if (!match) return undefined
  const [, owner, repo] = match
  if (!OWNER.test(owner) || !isRepoName(repo)) return undefined
  return { provider: 'github', owner, repo }
}

export const formatSharedRef = ({ provider, owner, repo }: SharedRef) => `${provider}:${owner}/${repo}`

// the link to pass around: opens the editor, which asks before loading
export const shareUrl = (ref: SharedRef, origin = window.location.origin) =>
  `${origin}/graph#${formatSharedRef(ref)}`

export const repositoryUrl = ({ owner, repo }: SharedRef) => `https://github.com/${owner}/${repo}`
