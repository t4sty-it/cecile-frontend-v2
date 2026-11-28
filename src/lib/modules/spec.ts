import { CommandError } from "@/lib/lang/exec"

// `#import <package>[@<version>] [as <alias>]`, the package written as on npm,
// or `#import <url> as <alias>` for a module served from this machine
export type ImportSpec = {
  // an npm package name, or the url of a local module (see isLocal)
  package: string,
  // a version or a dist-tag; undefined means latest
  version?: string,
  alias: string,
}

// npm's naming rules, loosely: lowercase, optionally scoped
const PACKAGE = /^(@[a-z0-9~][a-z0-9._~-]*\/)?[a-z0-9~][a-z0-9._~-]*$/
// an exact version or a dist-tag: the registry resolves both, but not ranges
const VERSION = /^[a-zA-Z0-9][a-zA-Z0-9.+_-]*$/
// the language's Identifier, so the alias can be typed as a node name
const ALIAS = /^[a-zA-Z_][a-zA-Z0-9_-]*$/

export const isAlias = (s: string) => ALIAS.test(s)

// the alias to propose for a package: its name without the scope, and without
// a "cecile-" prefix (cecile-euclid → euclid) unless that leaves no valid alias
export function suggestAlias(pkg: string): string {
  const name = pkg.split('/').at(-1)!
  const bare = name.replace(/^cecile-/, '')
  return isAlias(bare) ? bare : name
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

// A module served from this machine by its author's dev server, imported by
// url instead of package name: the dev loop before publishing. Local hosts
// only, or a pasted command could run code from anywhere, skipping npm.
export const isLocal = (pkg: string) => /^https?:\/\//.test(pkg)

// the url without trailing slashes, so the module's files resolve below it
function localUrl(s: string): string {
  let url: URL
  try {
    url = new URL(s)
  } catch {
    throw new CommandError(`"${s}" is not a valid url`)
  }
  if (!LOCAL_HOSTS.includes(url.hostname))
    throw new CommandError(`Modules can only be imported by url from this machine (localhost), not from ${url.hostname}`)
  if (url.search || url.hash || url.username || url.password)
    throw new CommandError(`"${s}" should be a plain url, like http://localhost:5174`)
  return url.origin + url.pathname.replace(/\/+$/, '')
}

// Why a package and version couldn't have come from #import, or undefined if
// they could: #import takes an npm name or a local url (as localUrl writes
// it), and a version or a tag. A patch file can name any module, so it's
// held to the same rules before anything is fetched, or opening a patch could
// load code from any server.
export function invalidModule(pkg: string, version: string): string | undefined {
  if (isLocal(pkg)) {
    let url: string
    try {
      url = localUrl(pkg)
    } catch (e) {
      return e instanceof Error ? e.message : String(e)
    }
    if (url !== pkg) return `"${pkg}" should be written ${url}`
  } else if (!PACKAGE.test(pkg)) {
    return `"${pkg}" is not a valid npm package name`
  }
  if (!VERSION.test(version)) return `"${version}" is not a valid version`
  return undefined
}

// the version follows the last `@` that isn't the scope's leading one
export function splitVersion(s: string): [string, string | undefined] {
  const at = s.lastIndexOf('@')
  return at > 0 ? [s.slice(0, at), s.slice(at + 1)] : [s, undefined]
}

export function parseImport(args: string[]): ImportSpec {
  const usage = 'Usage: #import <package>[@<version>] [as <alias>], or #import <url> as <alias>'
  if (args.length != 1 && args.length != 3) throw new CommandError(usage)
  if (args.length == 3 && args[1] != 'as') throw new CommandError(`Expected "as", found "${args[1]}". ${usage}`)

  if (isLocal(args[0])) {
    if (args.length != 3) throw new CommandError(`A module imported by url needs a name: #import ${args[0]} as <alias>`)
    if (!isAlias(args[2]))
      throw new CommandError(`"${args[2]}" is not a valid alias: use letters, digits, _ and -, not starting with a digit`)
    return { package: localUrl(args[0]), alias: args[2] }
  }

  const [pkg, version] = splitVersion(args[0])
  if (!PACKAGE.test(pkg)) throw new CommandError(`"${pkg}" is not a valid npm package name`)
  if (version !== undefined && !VERSION.test(version))
    throw new CommandError(`"${version}" is not a valid version: use an exact version (1.2.0) or a tag (latest)`)

  const alias = args[2] ?? pkg.split('/').at(-1)!
  if (!isAlias(alias))
    throw new CommandError(args[2] === undefined
      ? `"${alias}" can't be used as a module name: pick one with "as <alias>"`
      : `"${alias}" is not a valid alias: use letters, digits, _ and -, not starting with a digit`)

  return { package: pkg, version, alias }
}
