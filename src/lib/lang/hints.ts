import { ParamData } from "@/data/Param"
import { fuzzyFind } from "@/utils/fuzzyFind"
import { matchNode } from "./exec"
import { parse } from "./parser"

export type HintContext = {
  // node types and group templates, in the order creators match them
  names: string[],
  // a node type's params, or a group template's arguments; undefined for an
  // unknown name
  paramsOf: (name: string) => ParamData[] | undefined,
  // the nodes selectors can see
  nodes: { name: string, label?: string }[],
}

type ParsedTerm = { action: 'create' | 'select', node: string | null, label: string | null }

// Completions for what's being typed in the console, each completing the whole
// input. The word being typed is completed according to what precedes it:
// - `@`: the params the term before it can set
// - `@name=`: that param's options
// - `}`: the outputs of the term before it
// - anything else: node types and templates
// An inlet (`name{`) gets none: it's typed before the node it belongs to.
export function hintsFor(input: string, ctx: HintContext): string[] {
  const line = input.slice(input.lastIndexOf('\n') + 1)
  if (line.trimStart().startsWith('#')) return []

  const word = line.match(/[A-Za-z0-9_-]*$/)![0]
  const head = input.slice(0, input.length - word.length)
  const before = line.slice(0, line.length - word.length)
  const complete = (pool: string[]) => fuzzyFind(word, [...new Set(pool)]).map(x => head + x)

  if (before.endsWith('@'))
    return complete(settable(paramsBefore(before.slice(0, -1), ctx)).map(p => p.name))

  const option = before.match(/@([A-Za-z_][\w-]*)\s*=\s*$/)
  if (option) {
    const params = settable(paramsBefore(before.slice(0, option.index), ctx))
    const param = params.find(p => fuzzyFind(option[1], [p.name]).length > 0)
    return complete((param?.options ?? []).map(o => o.value + ''))
  }
  // inside a param expression (`@f=440*n`), not after a `=` connector
  if (/@[A-Za-z_][\w-]*\s*=[^<>=@{},]*$/.test(before)) return []

  const outlet = before.match(/\}\s*$/)
  if (outlet)
    return complete(paramsBefore(before.slice(0, outlet.index), ctx).filter(p => p.type == 'output').map(p => p.name))

  // a label, a count or nothing typed yet
  if (word.length == 0 || /:\s*$/.test(before) || /^\d/.test(word)) return []
  return complete(ctx.names)
}

// params that `@name=value` can set: not wiring endpoints
const settable = (params: ParamData[]) =>
  params.filter(p => p.type != 'output' && p.dataType != 'signal' && p.dataType != 'file')

// the params of the last term in `prefix`, a line typed so far
function paramsBefore(prefix: string, ctx: HintContext): ParamData[] {
  const term = lastTerm(prefix)
  if (term == null) return []

  const types = term.action == 'create'
    ? fuzzyFind(term.node ?? '', ctx.names).slice(0, 1)
    : ctx.nodes.filter(n => matchNode(term.node, term.label, n)).map(n => n.name)

  return [...new Set(types)].flatMap(type => ctx.paramsOf(type) ?? [])
}

function lastTerm(prefix: string): ParsedTerm | undefined {
  // a line opening a template body (`name := ( osc`) or a list of arguments
  // (`poly(osc`) only parses from its paren, or from the last comma
  const candidates = [prefix, prefix.slice(Math.max(prefix.lastIndexOf('('), prefix.lastIndexOf(',')) + 1)]
  for (const text of candidates) {
    try {
      const [line] = parse(text.trimEnd()) as unknown[]
      if (!Array.isArray(line)) continue
      const terms = line.filter((t: { action: string }) => t.action == 'create' || t.action == 'select')
      return terms.at(-1)
    } catch {
      // not a complete command: try the next candidate
    }
  }
  return undefined
}
