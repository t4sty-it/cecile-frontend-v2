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
    params?: CmdParam[]
}

// `written` is the value's source text
type CmdParam = { name: string, value: ParamExpr, written: string }

const usesVariables = (e: ParamExpr): boolean =>
  e.type == 'variable' ||
  (e.type == 'binary' && (usesVariables(e.left) || usesVariables(e.right))) ||
  ((e.type == 'unit' || e.type == 'negate') && usesVariables(e.expr))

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

// a number param's value as typed into its field (`40ms`, `C4+7`, `220*2`),
// in the param's unit; null when it isn't a number expression
export function evalParamInput(text: string, unit?: ParamUnit): number | null {
  try {
    const v = evalParamExpr(parse(text, { startRule: 'ParamInput' }) as ParamExpr, { n: 1, z: 0, r: Math.random() }, unit)
    return typeof v == 'number' && !Number.isNaN(v) ? v : null
  } catch {
    return null
  }
}

type Creator = BaseTerm & {
  action: 'create',
  quantity?: number,
  node: string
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

// group templates by name, as the parsed lines of their body
export type Definitions = Record<string, Definition['body']>

export type Env = {
  definitions?: Definitions,
  // a fresh group node at the current level; templates can't be instantiated without it
  buildGroup?: () => Node,
}

type Context = {
  definitions: Definitions,
  buildGroup?: () => Node,
  // templates being instantiated, to catch self-reference
  stack: string[],
}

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
  const result = execLines(
    lines,
    graph, nodeBuilders, origin,
    { definitions: env.definitions ?? {}, buildGroup: env.buildGroup, stack: [] },
  )
  metas.forEach(m => execMeta(metaCommands, m))
  return result
}

// meta commands are skipped: execProgram runs them
function execLines(
  lines: unknown[],
  graph: Graph,
  nodeBuilders: NodeBuilders,
  origin: Point,
  ctx: Context,
): { diff: Graph, definitions: Definitions } {

  const { diff, definitions } = lines.reduce<{ diff: Graph, origin: Point, definitions: Definitions }>(
    ({ diff, origin, definitions }, line) => {
      if (isMetaCommand(line))
        return { diff, origin, definitions }

      if (isHelpedCommand(line))
        throw new CommandError('Help (?) is not implemented yet')

      if (isDefinition(line))
        return { diff, origin, definitions: { ...definitions, [line.name]: line.body } }

      const current = g.union(graph, levelView(diff))
      const lineDiff = execLine(line as (Term | Connector)[], current, nodeBuilders, origin, { ...ctx, definitions })

      // the next line starts below the nodes this one created
      const shown = levelView(lineDiff)
      const created = s.valuesOf(shown.nodes)
      const bottom = Math.max(0, ...created.map(node =>
        node.position.y - origin.y + nodeHeight(paramRowCount(paramsOf(shown, node)))
      ))

      return {
        diff: g.union(diff, lineDiff),
        origin: created.length ? p.add(origin, p.of(0, bottom + lineGap)) : origin,
        definitions,
      }
    },
    { diff: emptyGraph(), origin, definitions: ctx.definitions }
  )
  return { diff, definitions }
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
      ? execSelect(graph, cmd)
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
(graph: Graph, cmd: Selector)
: Graph
{
  const matchedNodes = s.filter(
    graph.nodes,
    node => matchNode(cmd.node, cmd.label, node)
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
  ctx: Context = { definitions: {}, stack: [] },
): Graph {

  const nodeName = fuzzyFind(cmd.node, [...Object.keys(ctx.definitions), ...Object.keys(nodeBuilders)])[0]

  if (nodeName == null)
    throw new CommandError(`"${cmd.node}" is not a valid module name`)

  if (Object.hasOwn(ctx.definitions, nodeName))
    return execInstantiate(nodeBuilders, cmd, nodeName, origin, ctx)

  const toLabelledNode: (i:[Node, Param[]]) => [Node, Param[]] =
  ([node, params]) => [
    ({...node, label: cmd.label ?? undefined}),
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
    cmd.params
      ? params.map((param) => _toValuedParam(reverseFuzzyFilter(cmd.params!, param.name, p => p.name), param, idx))
      : params
  ]

  const _toValuedParam: (cmdParam: CmdParam | undefined, param: Param, idx: number) => Param =
  (cmdParam, param, idx) => {
    if (!cmdParam) return param
    if (param.options) {
      const wanted = evalWithContext(cmdParam.value, {idx: idx}) + ''
      const option = fuzzyFilter(wanted, param.options, o => o.value + '')[0]
      if (option == null)
        throw new CommandError(`"${wanted}" is not an option of ${param.name} (${param.options.map(o => o.value).join(', ')})`)
      return { ...param, value: option.value }
    }

    const { written: _, ...rest } = param
    const value = evalWithContext(cmdParam.value, {idx: idx}, param.unit)
    if (param.dataType == 'number') {
      if (typeof value != 'number')
        throw new CommandError(`${param.name} takes a number, not "${value}"`)
      if (!Number.isFinite(value))
        throw new CommandError(`${param.name} = ${cmdParam.written} isn't a finite number`)
    }
    // the field shows what was written, unless it reads differently on each
    // node of the batch (`n*10ms`): then it shows this node's own number
    return typeof value == 'number' && !usesVariables(cmdParam.value)
      ? { ...rest, value, written: cmdParam.written }
      : { ...rest, value }
  }

  const evalWithContext = (e: ParamExpr, ctx: {idx: number}, unit?: ParamUnit) =>
    evalParamExpr(e, { z: ctx.idx, n: ctx.idx + 1, r: Math.random() }, unit)


  return [...Array(cmd.quantity ?? 1).keys()]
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
// run on its own; definitions in the body don't leak out of it
function execInstantiate(
  nodeBuilders: NodeBuilders,
  cmd: Creator,
  name: string,
  origin: Point,
  ctx: Context,
): Graph {
  if (ctx.stack.includes(name))
    throw new CommandError(`"${name}" is defined in terms of itself`)
  if (ctx.buildGroup == null)
    throw new CommandError(`Cannot create the group "${name}" here`)
  if (cmd.params)
    throw new CommandError(`"${name}" is a group: its params can't be set`)

  const body = ctx.definitions[name]
  const inner = { ...ctx, stack: [...ctx.stack, name] }

  return [...Array(cmd.quantity ?? 1).keys()]
    .map(idx => {
      const { diff } = execLines(body, emptyGraph(), nodeBuilders, origin, inner)
      const nodes = s.valuesOf(diff.nodes)
      const ids = new Set(nodes.map(n => n.id))
      const top = (n: Node) => n.parentId == null || !ids.has(n.parentId)

      const group: Node = {
        ...ctx.buildGroup!(),
        name,
        label: cmd.label ?? undefined,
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