import { Definition, parse } from "@/lib/lang/parser"
import { ManifestError } from "./manifest"

export type AbstractionBody = Definition['body']

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null

// An abstraction's main file is a program that becomes the body of a group
// template, as if written inside `name := ( ... )`: so only commands and
// definitions, no meta commands (an abstraction can't import others yet) or
// help requests.
export function parseAbstraction(source: string): AbstractionBody {
  let lines: unknown[]
  try {
    lines = parse(source) as unknown[]
  } catch (e) {
    throw new ManifestError(`The module's program doesn't parse: ${e instanceof Error ? e.message : e}`)
  }

  lines.forEach((line, idx) => {
    if (isObject(line) && line.action === 'meta')
      throw new ManifestError(`Line ${idx + 1}: meta commands (#${line.target}) aren't allowed in a module`)
    if (isObject(line) && line.action === 'help')
      throw new ManifestError(`Line ${idx + 1}: help requests (?) aren't allowed in a module`)
  })

  return lines as AbstractionBody
}
