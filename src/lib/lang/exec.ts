import { Node } from "@/data/Node";
import { Param } from "@/data/Param";
import * as p from '@/data/Point';
import { Point } from "@/data/Point";
import { NODE_WIDTH, nodeHeight, paramRowCount } from "@/data/layout";
import { fuzzyFilter, fuzzyFind, reverseFuzzyFilter } from "@/utils/fuzzyFind";
import * as g from '../graph';
import * as s from '../set';
import { isGroup, isPort, pinsOf } from "../group";
import { Definition, HelpedCommand, MetaCommand, parse } from "./parser";
import { convert, LiteralUnit, noteToMidi, ParamUnit } from "./units";
import { edgeKey } from "../id";

type BaseTerm = {
    node: string | null,
    label: string | null,
    params?: CmdParam[] | null
}

// `written` is the value's source text
type CmdParam = { name: string, value: ParamExpr, written: string }

const someExpr = (e: ParamExpr, test: (e: ParamExpr) => boolean): boolean =>
  test(e) ||
  (e.type == 'binary' && (someExpr(e.left, test) || someExpr(e.right, test))) ||
  ((e.type == 'unit' || e.type == 'negate') && someExpr(e.expr, test))

const usesVariables = (e: ParamExpr) => someExpr(e, x => x.type == 'variable')

// built by the grammar's Param rules
export type ParamExpr =
  | { type: 'number', value: number }
  | { type: 'variable', name: 'n' | 'z' | 'r' }
  | { type: 'symbol', value: string }
  | { type: 'binary', op: '+' | '-' | '*' | '/' | '^', left: ParamExpr, right: ParamExpr }
  | { type: 'unit', unit: Exclude<LiteralUnit, 'note'>, expr: ParamExpr }
  | { type: 'negate', expr: ParamExpr }
  | { type: 'note', letter: string, accidental: '#' | 'b' | null, octave: number }

type ParamScope = { n: number, z: number, r: number }

// `unit` is the one the param declares: literals with a unit are converted
// into it on the spot, the rest is plain arithmetic (see ./units.ts)
export function evalParamExpr(e: ParamExpr, scope: ParamScope, unit?: ParamUnit): number | string {
  switch (e.type) {
    case 'number': return e.value
    case 'variable': return scope[e.name]
    case 'symbol': return e.value
    case 'note': return convert(noteToMidi(e.letter, e.accidental, e.octave), 'note', unit)
    case 'unit': {
      // the inner expression is in the literal's unit, not the param's
      const v = evalParamExpr(e.expr, scope)
      if (typeof v !== 'number')
        throw new CommandError(`"${v}" can't have a unit`)
      return convert(v, e.unit, unit)
    }
    case 'negate': {
      const v = evalParamExpr(e.expr, scope, unit)
      if (typeof v !== 'number')
        throw new CommandError(`"${v}" can't be used in arithmetic`)
      return -v
    }
    case 'binary': {
      const l = evalParamExpr(e.left, scope, unit)
      const r = evalParamExpr(e.right, scope, unit)
      if (typeof l !== 'number' || typeof r !== 'number')
        throw new CommandError(`"${typeof l === 'string' ? l : r}" can't be used in arithmetic`)
      switch (e.op) {
        case '+': return l + r
        case '-': return l - r
        case '*': return l * r
        case '/': return l / r
        case '^': return Math.pow(l, r)
      }
    }
  }
}

// the generated type doesn't describe the expression tree
const parseParamInput = (text: string) =>
  parse(text, { startRule: 'ParamInput' }) as unknown as ParamExpr

// a number param's value as typed into its field (`40ms`, `C4+7`, `220*2`),
// in the param's unit; null when it isn't a number expression
export function evalParamInput(text: string, unit?: ParamUnit): number | null {
  try {
    const v = evalParamExpr(parseParamInput(text), { n: 1, z: 0, r: Math.random() }, unit)
    return typeof v == 'number' && !Number.isNaN(v) ? v : null
  } catch {
    return null
  }
}

type Creator = BaseTerm & {
  action: 'create',
  // a name is an argument of the definition the term is in
  quantity?: number | string,
  node: string,
  args?: CallArg[],
}

// what a definition is given in `name(...)`
type CallArg =
  | { type: 'value', expr: ParamExpr }
  | { type: 'module' } & ModuleTerm

type ModuleTerm = {
  node: string,
  label: string | null,
  args?: CallArg[],
  params?: CmdParam[] | null,
}

type Selector = BaseTerm & {
  action: 'select'
}

type Connector = {
  action: 'connect',
  type: '1M' | '11' | 'M1',
  inlet?: string,
  outlet?: string,
}

const id = <T>(action: string) => (x: unknown): x is T =>
  typeof x === 'object' && x !== null && 'action' in x && x.action === action

const isHelpedCommand = id<HelpedCommand>('help')
const isMetaCommand = id<MetaCommand>('meta')
const isCreator = id<Creator>('create')
const isSelector = id<Selector>('select')
const isConnector = id<Connector>('connect')
const isDefinition = id<Definition>('define')


type Term = Creator | Selector
type Graph = g.Graph<Node, Param>
type NodeBuilders = Record<string, () => [Node, Param[]]>

// a group template: the parsed lines of its body, and the names of the
// arguments they can use
export type Template = { args: string[], body: Definition['body'] }
export type Definitions = Record<string, Template>

export type Env = {
  definitions?: Definitions,
  // a fresh group node at the current level; templates can't be instantiated without it
  buildGroup?: () => Node,
}

// The names a command can use. As in JS, a body sees its arguments, its own
// definitions, then those of the definitions it's written in and the global
// ones - never those of the body that instantiates it. Definitions are added
// as their line runs, so a body can use one that's defined after it.
type Scope = { names: Map<string, Binding>, parent?: Scope }

type Binding =
  | { kind: 'template', template: Template, scope: Scope }
  | { kind: 'arg', name: string, value: ArgValue }

// An argument, resolved where it's written: a value is an expression with no
// names or variables left (not yet a number, as its units are converted into
// those of the param it ends up in); a module keeps the scope its names are in
type ArgValue =
  | { kind: 'value', expr: ParamExpr }
  | { kind: 'module', term: ModuleTerm, scope: Scope, stack: Template[] }

// a param along with the scope its value's names are in
type ScopedParam = CmdParam & { scope: Scope }

type Context = {
  scope: Scope,
  buildGroup?: () => Node,
  // templates being instantiated, to catch self-reference
  stack: Template[],
  depth: number,
  // the nodes of this body created from an argument, by id: `$arg` selects
  // them, whatever module the argument is
  origins: Map<string, Binding>,
}

// stops definitions that instantiate each other through their arguments
const MAX_DEPTH = 50

const emptyContext = (): Context => ({ scope: { names: new Map() }, stack: [], depth: 0, origins: new Map() })

// Thrown for invalid-but-anticipated user input (e.g. an unresolvable
// outlet/inlet name) so callers can catch it and show a message, as opposed
// to a genuine programming error.
export class CommandError extends Error {}

export function exec(
  command: string,
  graph: Graph,
  nodeBuilders: NodeBuilders,
  origin: Point,
  metaCommands: Record<string, (...args: string[]) => void>,
  env: Env = {},
): Graph {
  return execProgram(command, graph, nodeBuilders, origin, metaCommands, env).diff
}

// Executes a program of one or more lines and returns the diff to union into
// `graph`, along with the definitions known after it. Lines run in order, each
// as if typed on its own: selectors in a line also see the nodes created by
// the lines before it. Nothing is applied unless every line succeeds, since
// the whole diff is returned at once.
export function execProgram(
  command: string,
  graph: Graph,
  nodeBuilders: NodeBuilders,
  origin: Point,
  metaCommands: Record<string, (...args: string[]) => void>,
  env: Env = {},
): { diff: Graph, definitions: Definitions } {
  const lines = parse(command) as unknown[]
  // checked up front, and run only once every line has: a failing program
  // has no effect at all, not even a meta command's
  const metas = lines.filter(isMetaCommand)
  metas.forEach(m => {
    if (!Object.hasOwn(metaCommands, m.target))
      throw new CommandError(`"#${m.target}" is not a command`)
  })
  const global: Scope = { names: new Map() }
  Object.entries(env.definitions ?? {}).forEach(([name, template]) =>
    global.names.set(name, { kind: 'template', template, scope: global }))

  const diff = execLines(
    lines,
    graph, nodeBuilders, origin,
    { ...emptyContext(), scope: global, buildGroup: env.buildGroup },
  )
  metas.forEach(m => execMeta(metaCommands, m))

  const definitions = Object.fromEntries([...global.names].flatMap(([name, b]) =>
    b.kind == 'template' ? [[name, b.template]] : []))
  return { diff, definitions }
}

// meta commands are skipped: execProgram runs them. Definitions go into
// ctx.scope
function execLines(
  lines: unknown[],
  graph: Graph,
  nodeBuilders: NodeBuilders,
  origin: Point,
  ctx: Context,
): Graph {

  return lines.reduce<{ diff: Graph, origin: Point }>(
    ({ diff, origin }, line) => {
      if (isMetaCommand(line))
        return { diff, origin }

      if (isHelpedCommand(line))
        throw new CommandError('Help (?) is not implemented yet')

      if (isDefinition(line)) {
        ctx.scope.names.set(line.name, { kind: 'template', template: templateOf(line), scope: ctx.scope })
        return { diff, origin }
      }

      const current = g.union(graph, levelView(diff))
      const lineDiff = execLine(line as (Term | Connector)[], current, nodeBuilders, origin, ctx)

      // the next line starts below the nodes this one created
      const shown = levelView(lineDiff)
      const created = s.valuesOf(shown.nodes)
      const bottom = Math.max(0, ...created.map(node =>
        node.position.y - origin.y + nodeHeight(paramRowCount(paramsOf(shown, node)))
      ))

      return {
        diff: g.union(diff, lineDiff),
        origin: created.length ? p.add(origin, p.of(0, bottom + lineGap)) : origin,
      }
    },
    { diff: emptyGraph(), origin }
  ).diff
}

function templateOf({ name, args, body }: Definition): Template {
  // a body saved before arguments existed has none
  const names: string[] = args ?? []
  const duplicate = names.find((arg, idx) => names.indexOf(arg) != idx)
  if (duplicate != null)
    throw new CommandError(`"${name}" has two arguments named "${duplicate}"`)
  // in a param's value they'd be read as the variable or the note
  const reserved = names.find(arg => parseParamInput(arg).type != 'symbol')
  if (reserved != null)
    throw new CommandError(`"${reserved}" can't name an argument: it already means something in a param's value`)
  return { args: names, body }
}

function lookup(scope: Scope, name: string): Binding | undefined {
  for (let s: Scope | undefined = scope; s != null; s = s.parent) {
    const binding = s.names.get(name)
    if (binding != null) return binding
  }
  return undefined
}

// arguments only go by their full name: abbreviated, they'd take over the
// modules whose names theirs start with
function lookupArg(scope: Scope, name: string) {
  const binding = lookup(scope, name)
  return binding?.kind == 'arg' ? binding : undefined
}

function templateNames(scope: Scope): string[] {
  const names = new Set<string>()
  for (let s: Scope | undefined = scope; s != null; s = s.parent)
    [...s.names.keys()].forEach(name => names.add(name))
  return [...names].filter(name => lookup(scope, name)!.kind == 'template')
}

// a module given by its name alone, which may have been meant as a symbol
// (`tone(saw)`)
const isBareName = (t: ModuleTerm) => !t.args?.length && !t.params?.length && t.label == null

// replaces the arguments in an expression with their values
function closeExpr(e: ParamExpr, scope: Scope): ParamExpr {
  switch (e.type) {
    case 'symbol': {
      const arg = lookupArg(scope, e.value)
      if (arg == null) return e
      if (arg.value.kind == 'value') return arg.value.expr
      if (isBareName(arg.value.term)) return { type: 'symbol', value: arg.value.term.node }
      throw new CommandError(`"${arg.name}" is a module: it can't be a param's value`)
    }
    case 'binary': return { ...e, left: closeExpr(e.left, scope), right: closeExpr(e.right, scope) }
    case 'unit':
    case 'negate': return { ...e, expr: closeExpr(e.expr, scope) }
    default: return e
  }
}

const closeVariables = (e: ParamExpr, vars: ParamScope): ParamExpr => {
  switch (e.type) {
    case 'variable': return { type: 'number', value: vars[e.name] }
    case 'binary': return { ...e, left: closeVariables(e.left, vars), right: closeVariables(e.right, vars) }
    case 'unit':
    case 'negate': return { ...e, expr: closeVariables(e.expr, vars) }
    default: return e
  }
}

const variablesAt = (idx: number): ParamScope => ({ z: idx, n: idx + 1, r: Math.random() })

// `vars` are those of the instance the argument is for
function argValue(arg: CallArg, scope: Scope, stack: Template[], vars: ParamScope): ArgValue {
  if (arg.type == 'module') return { kind: 'module', term: arg, scope, stack }

  if (arg.expr.type == 'symbol')
    return lookupArg(scope, arg.expr.value)?.value
      ?? { kind: 'module', term: { node: arg.expr.value, label: null }, scope, stack }

  const expr = closeVariables(closeExpr(arg.expr, scope), vars)
  // a mistake in it is reported here rather than where it's used
  evalParamExpr(expr, vars)
  return { kind: 'value', expr }
}

const emptyGraph = () => g.graphOf<Node, Param>([], [], [])

// what a line sees of the nodes it created: the top ones, with groups showing
// their pins and hiding their contents
function levelView(graph: Graph): Graph {
  const nodes = s.valuesOf(graph.nodes)
  const params = s.valuesOf(graph.params)
  const ids = new Set(nodes.map(n => n.id))
  const top = nodes.filter(n => n.parentId == null || !ids.has(n.parentId))

  return g.graphOf(
    top,
    top.flatMap(n => isGroup(n)
      ? pinsOf(nodes, params, n)
      : params.filter(param => param.parentId == n.id)),
    [],
  )
}

const lineGap = 60

function paramsOf(graph: Graph, node: Node): Param[] {
  return s.valuesOf(graph.params).filter(param => param.parentId == node.id)
}

// SELECT -> CREATE -> CONNECT
// The diff holds what was created and wired: selected nodes are left out, as
// they already exist (and selected groups only expose their pins).
function execLine(
  parsedTerms: (Term | Connector)[],
  graph: Graph,
  nodeBuilders: NodeBuilders,
  origin: Point,
  ctx: Context,
): Graph {
  // each term's column, counting terms only: connectors take no room
  const columnOf = (idx: number) => parsedTerms.slice(0, idx).filter(t => !isConnector(t)).length

  const terms = parsedTerms
    .map(cmd => isSelector(cmd)
      ? execSelect(graph, cmd, ctx)
      : cmd)
    .map((cmd, idx) => isCreator(cmd)
      ? execCreate(
          nodeBuilders,
          cmd,
          p.add(origin, horizontalOffset(columnOf(idx))),
          ctx,
        )
      : cmd)

  // created groups are wired through their pins
  const wirable = (idx: number) => isCreator(parsedTerms[idx])
    ? levelView(terms[idx] as Graph)
    : terms[idx] as Graph

  return terms
    .map((cmd, idx) => isConnector(cmd)
      ? g.graphOf<Node, Param>([], [], execConnect(wirable(idx - 1), cmd, wirable(idx + 1)).edges)
      : isCreator(parsedTerms[idx]) ? cmd as Graph : emptyGraph())
    .reduce((acc, cur) => g.union(acc, cur))
}

export function execMeta(metaCommands: Record<string, (...args: string[]) => void>, metaCommand: MetaCommand ) {
  const {target, args } = metaCommand
  if (!Object.hasOwn(metaCommands, target))
    throw new CommandError(`"#${target}" is not a command`)
  metaCommands[target](...args)
}

export function execSelect
(graph: Graph, cmd: Selector, ctx: Context = emptyContext())
: Graph
{
  const arg = cmd.node != null ? lookupArg(ctx.scope, cmd.node) : undefined
  if (arg?.value.kind == 'value')
    throw new CommandError(`"${arg.name}" is a value, not a module`)

  // the nodes made from an argument answer to its name, not to their type's:
  // the body can't know what it was given
  const matchedNodes = s.filter(
    graph.nodes,
    node => {
      if (cmd.node == null) return matchNode(null, cmd.label, node)
      if (ctx.origins.get(node.id) !== arg) return false
      return arg == null
        ? matchNode(cmd.node, cmd.label, node)
        : cmd.label == null || matchNode(null, cmd.label, node)
    }
  )

  const matchedNodesId = s.valuesOf(matchedNodes).map(node => node.id)
  const matchedNodeParams = s.filter(graph.params, p => matchedNodesId.includes(p.parentId))

  return g.graphOf(matchedNodes, matchedNodeParams, [])
}

export function matchNode(name: string | null, label: string | null, node: Pick<Node, "name" | "label">): boolean {
  const labelMatches = label != null && node.label != null && fuzzyFind(label, [node.label]).length > 0
  const nameMatches = name != null && fuzzyFind(name, [node.name]).length > 0

  // the grammar never makes a selector with neither
  if (label == null && name == null) throw new Error('A selector needs a name or a label')
  return (label == null || labelMatches) && (name == null || nameMatches)
}

export function execCreate(
  nodeBuilders: NodeBuilders,
  cmd: Creator,
  origin: Point,
  ctx: Context = emptyContext(),
): Graph {
  const quantity = quantityOf(cmd.quantity ?? 1, ctx.scope)
  const module = resolveModule(cmd, ctx.scope, ctx.stack, nodeBuilders)
  const created = module.template != null
    ? execInstantiate(nodeBuilders, module, module.template, quantity, origin, ctx)
    : execBuild(nodeBuilders, module, quantity, origin)

  const arg = lookupArg(ctx.scope, cmd.node)
  if (arg != null)
    s.valuesOf(levelView(created).nodes).forEach(n => ctx.origins.set(n.id, arg))
  return created
}

function quantityOf(quantity: number | string, scope: Scope): number {
  if (typeof quantity == 'number') return quantity
  const arg = lookupArg(scope, quantity)
  if (arg == null)
    throw new CommandError(`"${quantity}" is not a number of modules, nor an argument`)
  const value = arg.value.kind == 'value' ? evalParamExpr(arg.value.expr, variablesAt(0)) : undefined
  if (typeof value != 'number' || !Number.isInteger(value) || value < 0)
    throw new CommandError(`"${quantity}" must be a whole number to create that many modules`)
  return value
}

// what a term creates, followed through the arguments it goes by
type ResolvedModule = {
  name: string,
  label: string | null,
  // only for a group template, with the scope its body is written in
  template?: { template: Template, scope: Scope },
  // the arguments between parens, with the scope they're written in
  args: CallArg[],
  argScope: Scope,
  stack: Template[],
  // the first one that matches a param sets it
  params: ScopedParam[],
}

function resolveModule(term: ModuleTerm, scope: Scope, stack: Template[], nodeBuilders: NodeBuilders): ResolvedModule {
  const params = (term.params ?? []).map(param => ({ ...param, scope }))
  const args = term.args ?? []

  const arg = lookupArg(scope, term.node)
  if (arg != null) {
    const { value } = arg
    if (value.kind == 'value')
      throw new CommandError(`"${arg.name}" is a value, not a module`)
    if (args.length > 0)
      throw new CommandError(`"${arg.name}" is an argument: set its values with @name=value`)
    // the params the argument came with are defaults for the body to override
    const module = resolveModule(value.term, value.scope, value.stack, nodeBuilders)
    return { ...module, label: term.label ?? module.label, params: [...params, ...module.params] }
  }

  const name = fuzzyFind(term.node, [...templateNames(scope), ...Object.keys(nodeBuilders)])[0]
  if (name == null)
    throw new CommandError(`"${term.node}" is not a valid module name`)

  const binding = lookup(scope, name)
  if (binding?.kind != 'template' && args.length > 0)
    throw new CommandError(`"${name}" takes no arguments: set its params with @name=value`)

  return {
    name,
    label: term.label,
    template: binding?.kind == 'template' ? binding : undefined,
    args,
    argScope: scope,
    stack,
    params,
  }
}

function execBuild(
  nodeBuilders: NodeBuilders,
  { name: nodeName, label, params: cmdParams }: ResolvedModule,
  quantity: number,
  origin: Point,
): Graph {

  const toLabelledNode: (i:[Node, Param[]]) => [Node, Param[]] =
  ([node, params]) => [
    ({...node, label: label ?? undefined}),
    params
  ]
  
  const toPositionedNode: (n: [Node, Param[]], idx: number) => [Node, Param[]] =
  ([node, params], idx) => [
    ({
      ...node,
      position: p.add(
        origin,
        verticalOffset(paramRowCount(params), idx)
      )
    }),
    params
  ]


  const toValuedParams: (n: [Node, Param[]], idx: number) => [Node, Param[]] = 
  ([node, params], idx) => [
    node,
    params.map(param => _toValuedParam(reverseFuzzyFilter(cmdParams, param.name, p => p.name), param, idx))
  ]

  const _toValuedParam: (cmdParam: ScopedParam | undefined, param: Param, idx: number) => Param =
  (cmdParam, param, idx) => {
    if (!cmdParam) return param
    const expr = closeExpr(cmdParam.value, cmdParam.scope)
    if (param.options) {
      const wanted = evalParamExpr(expr, variablesAt(idx)) + ''
      const option = fuzzyFilter(wanted, param.options, o => o.value + '')[0]
      if (option == null)
        throw new CommandError(`"${wanted}" is not an option of ${param.name} (${param.options.map(o => o.value).join(', ')})`)
      return { ...param, value: option.value }
    }

    const { written: _, ...rest } = param
    const value = evalParamExpr(expr, variablesAt(idx), param.unit)
    if (param.dataType == 'number') {
      if (typeof value != 'number')
        throw new CommandError(`${param.name} takes a number, not "${value}"`)
      if (!Number.isFinite(value))
        throw new CommandError(`${param.name} = ${cmdParam.written} isn't a finite number`)
    }
    // the field shows what was written, unless it reads differently on each
    // node of the batch (`n*10ms`) or names an argument, which means nothing
    // out of its body: then it shows this node's own number
    const readsTheSame = !usesVariables(cmdParam.value) &&
      !someExpr(cmdParam.value, e => e.type == 'symbol' && lookupArg(cmdParam.scope, e.value) != null)
    return typeof value == 'number' && readsTheSame
      ? { ...rest, value, written: cmdParam.written }
      : { ...rest, value }
  }

  return [...Array(quantity).keys()]
    .map(_ => nodeBuilders[nodeName]())
    .map(toLabelledNode)
    .map(toPositionedNode)
    .map(toValuedParams)
    .reduce(
      (acc, cur) => g.union(
        acc,
        g.graphOf([cur[0]], cur[1], [])
      ),
      g.graphOf<Node, Param>([],[],[])
    )
}

// each instance is a group whose children are what the template body creates,
// run on its own with its arguments in scope; definitions in the body don't
// leak out of it
function execInstantiate(
  nodeBuilders: NodeBuilders,
  module: ResolvedModule,
  { template, scope }: { template: Template, scope: Scope },
  quantity: number,
  origin: Point,
  ctx: Context,
): Graph {
  const { name, label, stack } = module
  if (stack.includes(template))
    throw new CommandError(`"${name}" is defined in terms of itself`)
  if (ctx.buildGroup == null)
    throw new CommandError(`Cannot create the group "${name}" here`)
  if (ctx.depth >= MAX_DEPTH)
    throw new CommandError(`"${name}" is nested too deep: do its definitions use each other?`)

  return [...Array(quantity).keys()]
    .map(idx => {
      const diff = execLines(template.body, emptyGraph(), nodeBuilders, origin, {
        ...ctx,
        scope: { names: bindArgs(module, template, idx), parent: scope },
        stack: [...stack, template],
        depth: ctx.depth + 1,
        origins: new Map(),
      })
      const nodes = s.valuesOf(diff.nodes)
      const ids = new Set(nodes.map(n => n.id))
      const top = (n: Node) => n.parentId == null || !ids.has(n.parentId)

      const group: Node = {
        ...ctx.buildGroup!(),
        name,
        label: label ?? undefined,
        group: true,
        position: p.add(origin, verticalOffset(nodes.filter(n => top(n) && isPort(n)).length, idx)),
      }

      return g.graphOf<Node, Param>(
        [group, ...nodes.map(n => top(n) ? { ...n, parentId: group.id } : n)],
        diff.params,
        diff.edges,
      )
    })
    .reduce((acc, cur) => g.union(acc, cur))
}

// `@name=value` sets the argument with that name, winning over the one
// between parens, so that a body can set a definition's arguments just as it
// sets a module's params
function bindArgs({ name, args, argScope, stack, params }: ResolvedModule, template: Template, idx: number): Map<string, Binding> {
  if (args.length > template.args.length)
    throw new CommandError(template.args.length == 0
      ? `"${name}" takes no arguments`
      : `Too many arguments for "${name}": it takes ${template.args.join(', ')}`)

  const unknown = params.find(param => fuzzyFind(param.name, template.args).length == 0)
  if (unknown != null)
    throw new CommandError(`"${name}" has no argument named "${unknown.name}"`)

  return new Map(template.args.map((argName, i): [string, Binding] => {
    const param = reverseFuzzyFilter(params, argName, p => p.name)
    if (param == null && args[i] == null)
      throw new CommandError(`"${name}" needs a value for its argument "${argName}"`)
    const value = param != null
      ? argValue({ type: 'value', expr: param.value }, param.scope, stack, variablesAt(idx))
      : argValue(args[i], argScope, stack, variablesAt(idx))
    return [argName, { kind: 'arg', name: argName, value }]
  }))
}

export function execConnect(src: Graph, op: Connector, dst: Graph): Graph {

  // an outlet only ever refers to an audio output, and an inlet only ever to
  // an audio input - a 'param' (e.g. a device selector, a knob value) can
  // never be a wiring endpoint, no matter how well its name fuzzy-matches
  const srcOutputs = s.valuesOf(src.params).filter(x => x.type == 'output')
  const dstInputs = s.valuesOf(dst.params).filter(x => x.type == 'input')

  const srcParams = op.outlet
    ? fuzzyFilter(op.outlet, srcOutputs, x => x.name)
    : srcOutputs.filter(x => x.name == 'output')

  const dstParams = op.inlet
    ? fuzzyFilter(op.inlet, dstInputs, x => x.name)
    : dstInputs.filter(x => x.name == 'input')

  if (op.outlet && srcParams.length == 0)
    throw new CommandError(`No output named "${op.outlet}" found`)

  if (op.inlet && dstParams.length == 0)
    throw new CommandError(`No input named "${op.inlet}" found`)

  return g.graphOf<Node, Param>(
    s.union(src.nodes, dst.nodes),
    s.union(src.params, dst.params),
    op.type == '11'
      ? connect11(srcParams, dstParams)
      : connectMM(srcParams, dstParams)
  )
}

function connect11(srcParams: Param[], dstParams: Param[]): g.Edge[] {
  return srcParams
  .map(
    (srcParam, idx) => dstParams[idx]
      ? {
        id: edgeKey(srcParam.id, dstParams[idx].id),
        src: srcParam.id,
        dst: dstParams[idx].id
      }
      : null
  )
  .filter(Boolean) as g.Edge[]
}

function connectMM(srcParams: Param[], dstParams: Param[]): g.Edge[] {
  return srcParams.flatMap(
    srcParam => dstParams.map(
      dstParam => ({
        id: edgeKey(srcParam.id, dstParam.id),
        src: srcParam.id,
        dst: dstParam.id
      })
    )
  )
}

export function horizontalOffset(nodeIndex: number): Point {
  const gap = 60

  return p.of((NODE_WIDTH + gap) * nodeIndex, 0)
}

export function verticalOffset(numParams: number, nodeIndex: number): Point {
  const gap = 20

  return p.of(
    0,
    (nodeHeight(numParams) + gap) * nodeIndex
  )
}