import { CommandError } from "@/lib/lang/exec"

// `#import <package>[@<version>] [as <alias>]`, the package written as on npm
export type ImportSpec = {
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

// the version follows the last `@` that isn't the scope's leading one
export function splitVersion(s: string): [string, string | undefined] {
  const at = s.lastIndexOf('@')
  return at > 0 ? [s.slice(0, at), s.slice(at + 1)] : [s, undefined]
}

export function parseImport(args: string[]): ImportSpec {
  const usage = 'Usage: #import <package>[@<version>] [as <alias>]'
  if (args.length != 1 && args.length != 3) throw new CommandError(usage)
  if (args.length == 3 && args[1] != 'as') throw new CommandError(`Expected "as", found "${args[1]}". ${usage}`)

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
