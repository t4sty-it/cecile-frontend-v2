import { CommandError, Definitions } from "@/lib/lang/exec"
import { ImportSpec, isLocal, parseImport } from "./spec"
import { Imports, LoadedModule } from "./registry"

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null

// `#import` lines are hoisted: their modules are fetched before the program
// runs, and they're usable anywhere in it
export const importsOf = (lines: unknown[]): ImportSpec[] => lines
  .filter(l => isObject(l) && l.action === 'meta' && l.target === 'import')
  .map(l => parseImport((l as { args: string[] }).args))

// the group templates a program defines at its top level
export const definedNamesOf = (lines: unknown[]): string[] => lines
  .filter(l => isObject(l) && l.action === 'define')
  .map(l => (l as { name: string }).name)

// an import the patch already satisfies needs no fetch: re-running
// `#import @alice/wavefolder` keeps the version the patch has. A local module
// is fetched every time: re-running its import is how its code is reloaded
export const isSatisfied = (spec: ImportSpec, imports: Imports) => {
  const existing = imports[spec.alias]
  return !isLocal(spec.package) && existing !== undefined &&
    existing.package == spec.package &&
    (spec.version === undefined || spec.version == existing.version)
}

export type ModuleState = { imports: Imports, definitions: Definitions }

// Adds the imported modules to the patch under their aliases. Abstractions
// also become group templates, so they keep working without the network.
// An alias never silently shadows anything.
export function applyImports(
  state: ModuleState,
  imported: { spec: ImportSpec, module?: LoadedModule }[],
  builtins: string[],
  // names of the placeholders a removed module left behind, see orphanNames
  orphans: string[] = [],
): ModuleState {
  return imported.reduce<ModuleState>(({ imports, definitions }, { spec, module }) => {
    const { alias } = spec
    const existing = imports[alias]

    if (existing !== undefined) {
      if (existing.package != spec.package)
        throw new CommandError(`"${alias}" already stands for ${existing.package}: pick another name with "as <alias>"`)
      if (module === undefined || module.ref.version == existing.version)
        return { imports, definitions }
      // a local module reloaded with new code replaces the old one
      if (isLocal(spec.package))
        return {
          imports: { ...imports, [alias]: module.ref },
          definitions: 'body' in module ? { ...definitions, [alias]: { args: [], body: module.body } } : definitions,
        }
      throw new CommandError(`"${alias}" is already ${existing.package}@${existing.version}: import ${module.ref.version} under another name`)
    }

    if (module === undefined) throw new Error(`${spec.package} wasn't loaded`)
    if (builtins.includes(alias))
      throw new CommandError(`"${alias}" is a built-in module: pick another name with "as <alias>"`)
    if (Object.hasOwn(definitions, alias))
      throw new CommandError(`"${alias}" is already a group definition: pick another name with "as <alias>"`)
    // they'd come back to life with code whose params may not match theirs
    if (orphans.includes(alias))
      throw new CommandError(`"${alias}" is still the name of placeholders left by a removed module: delete them or pick another name with "as <alias>"`)

    return {
      imports: { ...imports, [alias]: module.ref },
      definitions: 'body' in module ? { ...definitions, [alias]: { args: [], body: module.body } } : definitions,
    }
  }, state)
}

// Drops a module from the patch. A worklet's nodes stay, with their params
// and wires, as placeholders (their node type is gone); an abstraction's
// instances are plain groups that keep working, only its definition goes.
export function removeImport({ imports, definitions }: ModuleState, alias: string): ModuleState {
  const ref = imports[alias]
  if (ref === undefined) return { imports, definitions }
  const { [alias]: _, ...otherImports } = imports
  if (ref.kind != 'abstraction') return { imports: otherImports, definitions }
  const { [alias]: __, ...otherDefinitions } = definitions
  return { imports: otherImports, definitions: otherDefinitions }
}

// the names of the nodes a removed module left behind: neither groups, nor
// built-in, nor imported
export const orphanNames = (nodes: { name: string, group?: boolean }[], imports: Imports, builtins: string[]): string[] =>
  [...new Set(nodes
    .filter(n => !n.group && !builtins.includes(n.name) && !Object.hasOwn(imports, n.name))
    .map(n => n.name))]

// a definition in the program can't take an imported module's name
export function checkDefinitions(names: string[], imports: Imports) {
  const clash = names.find(name => Object.hasOwn(imports, name))
  if (clash) throw new CommandError(`"${clash}" is an imported module and can't be redefined`)
}
