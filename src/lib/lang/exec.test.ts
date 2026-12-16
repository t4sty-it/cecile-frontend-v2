import { test, expect } from 'bun:test'
import { CommandError, exec, execProgram, execConnect, execCreate, execSelect, horizontalOffset } from './exec'
import { graphOf } from '../graph'
import { Node } from '@/data/Node'
import { Param } from '@/data/Param'
import { length, valuesOf } from '../set'
import * as p from '@/data/Point'

const pos = () => ({x: 0, y: 0})

function catchThrown(fn: () => unknown): unknown {
  try {
    fn()
    return undefined
  } catch (e) {
    return e
  }
}

function makeGraph() {
  return graphOf<Node, Param>(
    [
      { id: 'n1', name: 'x', position: pos()},
      { id: 'n2', name: 'y', position: pos()},
    ],

    [
      { id: 'p1', dataType: 'number', name: 'output', type: 'output', parentId: 'n1' },
      { id: 'p2', dataType: 'number', name: 'input', type: 'input', parentId: 'n2' },
    ],

    []
  )
}

test('execSelection', () => {
  const graph = makeGraph()

  const selection = execSelect(graph, { action: 'select', label: null, node: 'x' })
  expect(length(selection.nodes)).toBe(1)
  expect(length(selection.params)).toBe(1)
  const n = valuesOf(selection.nodes)[0]
  const p = valuesOf(selection.params)[0]
  expect(p.parentId).toBe(n.id)
})

test('execCreate', () => {
  const nodeBuilders: Record<string, () => [Node, Param[]]> = {
    x: () => [
      {id: 'x', name: 'x', position: pos()},
      [
        {id: 'xp', parentId: 'x', dataType: 'number', name: 'p', type: 'input'}
      ]
    ]
  }
  const creation = execCreate(nodeBuilders, {action: 'create', node: 'x', quantity: 1, label: null}, {x: 0, y: 0})
  expect(length(creation.nodes)).toBe(1)
  expect(length(creation.params)).toBe(1)
  expect(length(creation.edges)).toBe(0)
})

test('execCreate throws a recoverable CommandError when no node builder matches', () => {
  const nodeBuilders: Record<string, () => [Node, Param[]]> = {
    oscillator: () => [
      {id: 'x', name: 'oscillator', position: pos()},
      []
    ]
  }
  const thrown = catchThrown(() =>
    execCreate(nodeBuilders, {action: 'create', node: 'zzz', quantity: 1, label: null}, {x: 0, y: 0})
  )
  expect(thrown).toBeInstanceOf(CommandError)
})

test('execConnect', () => {
  const g1 = graphOf<Node, Param>(
    [
      { id: 'n1', name: 'x', position: pos() },
      { id: 'n3', name: 'x', position: pos() }
    ],
    [
      { id: 'p1', dataType: 'number', name: 'output', type: 'output', parentId: 'n1' },
      { id: 'p2', dataType: 'number', name: 'output', type: 'output', parentId: 'n3' }
    ],
    []
  )

  const g2 = graphOf<Node, Param>(
    [{ id: 'n2', name: 'y', position: pos() }],
    [{ id: 'p2', dataType: 'number', name: 'input', type: 'input', parentId: 'n2' }],
    []
  )
 
  const c1 = execConnect(g1, {action: 'connect', type: 'M1'}, g2)
  expect(length(c1.edges)).toBe(2)

  const c2 = execConnect(g1, {action: 'connect', type: '11', inlet: 'i'}, g2)
  expect(length(c2.edges)).toBe(1)
})

function midiKeyboardInLikeGraph() {
  // Mirrors midi-keyboard-in's real params: a 'device' param (type 'param',
  // just a config value) alongside 'frequency'/'velocity' outputs (type
  // 'output', real signal sources).
  return graphOf<Node, Param>(
    [{ id: 'n1', name: 'midi-keyboard-in', position: pos() }],
    [
      { id: 'p-device', dataType: 'string', name: 'device', type: 'param', parentId: 'n1' },
      { id: 'p-frequency', dataType: 'number', name: 'frequency', type: 'output', parentId: 'n1' },
      { id: 'p-velocity', dataType: 'number', name: 'velocity', type: 'output', parentId: 'n1' },
    ],
    []
  )
}

function ahrLikeGraph() {
  return graphOf<Node, Param>(
    [{ id: 'n2', name: 'ahr', position: pos() }],
    [{ id: 'p-input', dataType: 'number', name: 'input', type: 'input', parentId: 'n2' }],
    []
  )
}

test('execConnect never wires an outlet to a non-output param, even on a fuzzy substring match', () => {
  // 'device' contains a 'v' but is a config param, not an audio output - it
  // must never be treated as a valid match for outlet 'v'.
  const c = execConnect(midiKeyboardInLikeGraph(), {action: 'connect', type: 'M1', outlet: 'v'}, ahrLikeGraph())
  expect(length(c.edges)).toBe(1)
  expect(valuesOf(c.edges)[0].src).toBe('p-velocity')
})

test('execConnect throws a recoverable CommandError when an outlet only matches a non-output param', () => {
  const thrown = catchThrown(() =>
    execConnect(midiKeyboardInLikeGraph(), {action: 'connect', type: 'M1', outlet: 'device'}, ahrLikeGraph())
  )
  expect(thrown).toBeInstanceOf(CommandError)
})

test('execConnect throws a recoverable CommandError when an inlet only matches a non-input param', () => {
  const g1 = graphOf<Node, Param>(
    [{ id: 'n1', name: 'osc', position: pos() }],
    [{ id: 'p-output', dataType: 'number', name: 'output', type: 'output', parentId: 'n1' }],
    []
  )

  const g2 = graphOf<Node, Param>(
    [{ id: 'n2', name: 'ahr', position: pos() }],
    [
      { id: 'p-attack', dataType: 'number', name: 'attack', type: 'param', parentId: 'n2' },
      { id: 'p-input', dataType: 'number', name: 'input', type: 'input', parentId: 'n2' },
    ],
    []
  )

  const thrown = catchThrown(() =>
    execConnect(g1, {action: 'connect', type: 'M1', inlet: 'attack'}, g2)
  )
  expect(thrown).toBeInstanceOf(CommandError)
})

test('execConnect still fans out an outlet across every output-type param it fuzzy-matches', () => {
  // A loose single-character match against 'e' is expected to hit both
  // outputs ('frequency' and 'velocity' both contain an 'e') - that's fine,
  // as long as neither is the unrelated 'device' param.
  const c = execConnect(midiKeyboardInLikeGraph(), {action: 'connect', type: 'M1', outlet: 'e'}, ahrLikeGraph())
  expect(length(c.edges)).toBe(2)
  expect(valuesOf(c.edges).map(e => e.src).sort()).toEqual(['p-frequency', 'p-velocity'])
})

test('exec', () => {

  const pos = () => ({x: 0, y: 0})

  const graph = graphOf<Node, Param>(
    [
      {id: 'n1', name: 'x', position: pos(), value: 0} as Node,
      {id: 'n2', name: 'y', position: pos(), value: 1} as Node,
    ],

    [
      {id: 'p1', dataType: 'number', name: 'output', type: 'output', parentId: 'n1'},
      {id: 'p2', dataType: 'number', name: 'input', type: 'input', parentId: 'n2'},
    ],
    
    []
  )
  const result = exec('$x = $y', graph, {}, {x: 0, y: 0}, {})

  expect(valuesOf(result!.edges).length).toBe(1)
})

test('horizontalOffset', () => {
  expect(horizontalOffset(0)).toEqual(p.of(0, 0))
  expect(horizontalOffset(1).x).toBeGreaterThan(0)
  expect(horizontalOffset(1).x).toBeLessThan(horizontalOffset(2).x)
})
// builders with unique ids, an `input` and an `output` each
function multilineBuilders(): Record<string, () => [Node, Param[]]> {
  let count = 0
  const builder = (name: string) => (): [Node, Param[]] => {
    const id = `${name}${count++}`
    return [
      { id, name, position: pos() },
      [
        { id: `${id}.in`, dataType: 'signal', name: 'input', type: 'input', parentId: id },
        { id: `${id}.out`, dataType: 'signal', name: 'output', type: 'output', parentId: id },
      ]
    ]
  }
  return { osc: builder('osc'), gain: builder('gain') }
}

const emptyGraph = () => graphOf<Node, Param>([], [], [])

test('exec runs every line of a multi-line command', () => {
  const result = exec('osc > gain\nosc', emptyGraph(), multilineBuilders(), p.of(0, 0), {})

  expect(length(result.nodes)).toBe(3)
  expect(length(result.edges)).toBe(1)
})

test('exec lets a selector see the nodes created by previous lines', () => {
  const result = exec('osc:a\ngain > $osc:a', emptyGraph(), multilineBuilders(), p.of(0, 0), {})

  expect(length(result.nodes)).toBe(2)
  expect(valuesOf(result.edges)).toEqual([{ id: 'gain1.out:osc0.in', src: 'gain1.out', dst: 'osc0.in' }])
})

test('exec selectors never see nodes created by later lines', () => {
  const result = exec('gain > $osc\nosc', emptyGraph(), multilineBuilders(), p.of(0, 0), {})

  expect(length(result.edges)).toBe(0)
})

test('exec ignores blank lines and surrounding whitespace', () => {
  const result = exec('\n  osc > gain  \n\n\t\ngain\n', emptyGraph(), multilineBuilders(), p.of(0, 0), {})

  expect(length(result.nodes)).toBe(3)
})

test('exec throws on any failing line, so nothing is applied', () => {
  const thrown = catchThrown(() => exec('osc > gain\nzzz', emptyGraph(), multilineBuilders(), p.of(0, 0), {}))

  expect(thrown).toBeInstanceOf(CommandError)
})

test('exec places each line below the nodes created by the previous one', () => {
  const result = exec('osc\ngain\n$osc > $gain\nosc', emptyGraph(), multilineBuilders(), p.of(10, 10), {})
  const ys = valuesOf(result.nodes)
    .toSorted((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map(node => node.position.y)

  // creation order is osc0, gain1, osc2; the selector-only line doesn't move the origin
  const [gain1, osc0, osc2] = ys
  expect(osc0).toBe(10)
  expect(gain1).toBeGreaterThan(osc0)
  expect(osc2 - gain1).toBe(gain1 - osc0)
})

test('exec runs meta commands among other lines', () => {
  const logged: string[][] = []
  const result = exec('#log a b\nosc', emptyGraph(), multilineBuilders(), p.of(0, 0), { log: (...args) => { logged.push(args) } })

  expect(logged).toEqual([['a', 'b']])
  expect(length(result.nodes)).toBe(1)
})

test('exec runs no meta command when a later line fails', () => {
  const logged: string[][] = []
  expect(() => exec('#log a\nnotamodule', emptyGraph(), multilineBuilders(), p.of(0, 0), { log: (...args) => { logged.push(args) } }))
    .toThrow('"notamodule" is not a valid module name')
  expect(logged).toEqual([])
})

test('exec rejects an unknown meta command before running anything', () => {
  const logged: string[][] = []
  expect(() => exec('#log a\n#nope', emptyGraph(), multilineBuilders(), p.of(0, 0), { log: (...args) => { logged.push(args) } }))
    .toThrow('"#nope" is not a command')
  expect(logged).toEqual([])
})

// builders with ports, plus a group builder, for template tests
function templateEnv() {
  const builders = multilineBuilders()
  let count = 0
  const port = (name: string) => (): [Node, Param[]] => {
    const id = `${name}${count++}`
    return [
      { id, name, position: pos() },
      [
        { id: `${id}.in`, dataType: 'signal', name: 'input', type: 'input', parentId: id },
        { id: `${id}.out`, dataType: 'signal', name: 'output', type: 'output', parentId: id },
      ]
    ]
  }
  return {
    builders: { ...builders, inlet: port('inlet'), outlet: port('outlet') },
    env: { buildGroup: (): Node => ({ id: `g${count++}`, name: 'group', position: pos() }) },
  }
}

test('a definition creates nothing, an instance creates a group with the body inside', () => {
  const { builders, env } = templateEnv()
  const { diff, definitions } = execProgram(
    'saw := ( inlet:freq > 3*osc > outlet )\nsaw:lead',
    emptyGraph(), builders, p.of(0, 0), {}, env,
  )
  expect(Object.keys(definitions)).toEqual(['saw'])

  const nodes = valuesOf(diff.nodes)
  const group = nodes.find(n => n.group)!
  expect(group).toMatchObject({ name: 'saw', label: 'lead' })
  expect(nodes.filter(n => n.parentId === group.id)).toHaveLength(5)
  expect(length(diff.edges)).toBe(6)
})

test('definitions outlive the program and instances get fresh nodes', () => {
  const { builders, env } = templateEnv()
  const { definitions } = execProgram('saw := ( osc > outlet )', emptyGraph(), builders, p.of(0, 0), {}, env)
  const diff = exec('2*saw', emptyGraph(), builders, p.of(0, 0), {}, { ...env, definitions })

  const nodes = valuesOf(diff.nodes)
  expect(nodes.filter(n => n.group)).toHaveLength(2)
  expect(nodes.filter(n => n.name === 'osc')).toHaveLength(2)
})

test('created groups are wired through their pins', () => {
  const { builders, env } = templateEnv()
  const diff = exec('saw := ( inlet > osc > outlet )\ngain > saw > gain', emptyGraph(), builders, p.of(0, 0), {}, env)

  const nodes = valuesOf(diff.nodes)
  const ports = nodes.filter(n => n.name === 'inlet' || n.name === 'outlet').map(n => n.id)
  const gains = nodes.filter(n => n.name === 'gain').map(n => n.id)
  const parentOf = (id: string) => valuesOf(diff.params).find(p => p.id === id)!.parentId
  const outer = valuesOf(diff.edges).filter(e => gains.includes(parentOf(e.src)) || gains.includes(parentOf(e.dst)))

  expect(outer).toHaveLength(2)
  expect(outer.every(e => ports.includes(parentOf(e.src)) || ports.includes(parentOf(e.dst)))).toBe(true)
  // port params keep their owner, they are not re-parented as pins
  expect(valuesOf(diff.params).filter(p => p.parentId === nodes.find(n => n.group)!.id)).toHaveLength(0)
})

test('selectors see a created group, not its contents', () => {
  const { builders, env } = templateEnv()
  const diff = exec('saw := ( osc > outlet )\nsaw\n$osc > gain', emptyGraph(), builders, p.of(0, 0), {}, env)
  expect(valuesOf(diff.edges).filter(e => e.dst.startsWith('gain'))).toHaveLength(0)

  const wired = exec('saw := ( osc > outlet )\nsaw\n$saw > gain', emptyGraph(), builders, p.of(0, 0), {}, env)
  expect(valuesOf(wired.edges).filter(e => e.dst.startsWith('gain'))).toHaveLength(1)
})

test('definitions in a body are local to it', () => {
  const { builders, env } = templateEnv()
  const { diff, definitions } = execProgram(
    'pair := (\n  one := ( osc > outlet )\n  2*one\n)\npair',
    emptyGraph(), builders, p.of(0, 0), {}, env,
  )
  expect(Object.keys(definitions)).toEqual(['pair'])
  const groups = valuesOf(diff.nodes).filter(n => n.group)
  expect(groups.map(n => n.name).toSorted()).toEqual(['one', 'one', 'pair'])

  expect(catchThrown(() => exec('one', emptyGraph(), builders, p.of(0, 0), {}, { ...env, definitions })))
    .toBeInstanceOf(CommandError)
})

test('a template cannot instantiate itself', () => {
  const { builders, env } = templateEnv()
  expect(catchThrown(() => exec('loop := ( loop )\nloop', emptyGraph(), builders, p.of(0, 0), {}, env)))
    .toBeInstanceOf(CommandError)
})

test('a polyphonic note input wires one voice per frequency outlet, in order', () => {
  const { builders, env } = templateEnv()
  const poly = (): [Node, Param[]] => [
    { id: 'poly', name: 'polynote4', position: pos() },
    [1, 2, 3, 4].flatMap((i): Param[] => [
      { id: `poly.f${i}`, dataType: 'signal', name: `frequency${i}`, type: 'output', parentId: 'poly' },
      { id: `poly.v${i}`, dataType: 'signal', name: `velocity${i}`, type: 'output', parentId: 'poly' },
    ]),
  ]
  const diff = exec(
    'voice := ( inlet:frequency > osc > outlet )\npolynote4 }frequency = frequency{ 4*voice',
    emptyGraph(), { ...builders, polynote4: poly }, p.of(0, 0), {}, env,
  )

  const nodes = valuesOf(diff.nodes)
  const params = valuesOf(diff.params)
  const groupOf = (paramId: string) => nodes.find(n => n.id === params.find(p => p.id === paramId)!.parentId)!.parentId
  const groups = nodes.filter(n => n.group).map(n => n.id)

  const fromPoly = valuesOf(diff.edges).filter(e => e.src.startsWith('poly.'))
  expect(fromPoly.map(e => e.src)).toEqual(['poly.f1', 'poly.f2', 'poly.f3', 'poly.f4'])
  expect(fromPoly.map(e => groupOf(e.dst))).toEqual(groups)
})

test('param expressions are evaluated without eval, which the CSP blocks', () => {
  const realEval = globalThis.eval
  globalThis.eval = () => { throw new EvalError('call to eval() blocked by CSP') }
  try {
    const result = exec('3*gain @input=(n + 1) * 2 ^ 2 - z / 2', emptyGraph(), multilineBuilders(), p.of(0, 0), {})
    const values = valuesOf(result.params).filter(x => x.name === 'input').map(x => x.value)
    expect(values).toEqual([8, 11.5, 15])
    const sym = exec('gain @input=sine', emptyGraph(), multilineBuilders(), p.of(0, 0), {})
    expect(valuesOf(sym.params).find(x => x.name === 'input')?.value).toBe('sine')
  } finally {
    globalThis.eval = realEval
  }
})

// one node with a number param and an option param
function valuedBuilders(): Record<string, () => [Node, Param[]]> {
  return {
    osc: () => [
      { id: 'osc', name: 'osc', position: pos() },
      [
        { id: 'osc.freq', parentId: 'osc', dataType: 'number', name: 'frequency', type: 'input' },
        {
          id: 'osc.shape', parentId: 'osc', dataType: 'string', name: 'shape', type: 'input',
          options: [{ value: 'sine', label: 'Sine' }, { value: 'square', label: 'Square' }],
        },
      ],
    ],
  }
}

const valueOfParam = (graph: ReturnType<typeof exec>, name: string) =>
  valuesOf(graph.params).find(p => p.name == name)?.value

test('exec sets an option param by fuzzy match', () => {
  const result = exec('osc @shape=sq', emptyGraph(), valuedBuilders(), p.of(0, 0), {})
  expect(valueOfParam(result, 'shape')).toBe('square')
})

test('exec rejects an option that matches none', () => {
  expect(() => exec('osc @shape=zzz', emptyGraph(), valuedBuilders(), p.of(0, 0), {}))
    .toThrow('"zzz" is not an option of shape (sine, square)')
})

test('exec sets a param to a negative number', () => {
  const result = exec('osc @frequency=-5', emptyGraph(), valuedBuilders(), p.of(0, 0), {})
  expect(valueOfParam(result, 'frequency')).toBe(-5)
})

test('exec rejects a number param set to a symbol', () => {
  expect(() => exec('osc @frequency=loud', emptyGraph(), valuedBuilders(), p.of(0, 0), {}))
    .toThrow('frequency takes a number, not "loud"')
})

test('exec rejects a number param that is not finite', () => {
  expect(() => exec('osc @frequency=1/0', emptyGraph(), valuedBuilders(), p.of(0, 0), {}))
    .toThrow("frequency = 1/0 isn't a finite number")
})

// definitions with arguments

// runs a program on modules with a shape, a frequency and a gain param each
function runWithArgs(program: string) {
  let count = 0
  const node = (name: string, ports: string[]) => (): [Node, Param[]] => {
    const id = `${name}${count++}`
    const signal = (param: string, type: 'input' | 'output'): Param =>
      ({ id: `${id}.${param}`, dataType: 'signal', name: param, type, parentId: id })
    return [
      { id, name, position: pos() },
      ports.length == 0 ? [signal('input', 'input'), signal('output', 'output')] : [
        signal('input', 'input'),
        { id: `${id}.shape`, dataType: 'string', name: 'shape', type: 'param', parentId: id, value: 'sine', options: ['sine', 'sawtooth', 'square'].map(value => ({ value, label: value })) },
        { id: `${id}.frequency`, dataType: 'number', name: 'frequency', type: 'input', parentId: id, value: 1, unit: 'hz' },
        signal('output', 'output'),
      ],
    ]
  }
  const { diff, definitions } = execProgram(program, emptyGraph(), {
    oscillator: node('oscillator', ['all']), filter: node('filter', ['all']), gain: node('gain', ['all']),
    inlet: node('inlet', []), outlet: node('outlet', []),
  }, p.of(0, 0), {}, { buildGroup: () => ({ id: `g${count++}`, name: 'group', position: pos() }) })

  const nodes = valuesOf(diff.nodes)
  const params = valuesOf(diff.params)
  const values = (name: string, param: string) => nodes
    .filter(n => n.name == name)
    .map(n => params.find(x => x.parentId == n.id && x.name == param)!)
  return {
    definitions, nodes, params,
    edges: valuesOf(diff.edges),
    freqs: (name = 'oscillator') => values(name, 'frequency').map(x => x.value),
    written: (name = 'oscillator') => values(name, 'frequency').map(x => x.written),
    shapes: (name = 'oscillator') => values(name, 'shape').map(x => x.value),
    count: (name: string) => nodes.filter(n => n.name == name).length,
  }
}

const failure = (program: string) => {
  const e = catchThrown(() => runWithArgs(program))
  expect(e).toBeInstanceOf(CommandError)
  return (e as CommandError).message
}

test('a module argument is created with its params, under those of the body', () => {
  const harmonics = 'harmonics(child) := ( 4*child@frequency=n*110 > outlet )\n'
  const merged = runWithArgs(harmonics + 'harmonics(osc@shape=saw)')
  expect(merged.freqs()).toEqual([110, 220, 330, 440])
  expect(merged.shapes()).toEqual(Array(4).fill('sawtooth'))
  // the body wins, however the two are spelled
  expect(runWithArgs(harmonics + 'harmonics(osc@freq=50)').freqs()).toEqual([110, 220, 330, 440])
})

test('an argument\'s params are evaluated for each copy', () => {
  const chorus = 'chorus(child) := ( 4*child > outlet )\n'
  expect(runWithArgs(chorus + 'chorus(osc@frequency=n*10)').freqs()).toEqual([10, 20, 30, 40])
  expect(new Set(runWithArgs(chorus + 'chorus(osc@frequency=r)').freqs()).size).toBe(4)
  expect(runWithArgs(chorus + 'voice(f) := ( osc@freq=f )\nchorus(voice(n*10))').freqs()).toEqual([10, 20, 30, 40])
})

test('an argument may have the name of the definition it is given', () => {
  const r = runWithArgs('voice := ( osc > outlet )\npoly(voice) := ( 4*voice > outlet )\npoly(voice)')
  expect(r.count('voice')).toBe(4)
  expect(r.count('oscillator')).toBe(4)
})

test('names are resolved where they are written', () => {
  const tones = 'tone := ( osc@shape=saw > outlet )\n'
  // an argument, despite the body's own definition
  expect(runWithArgs(tones + 'wrap(child) := (\ntone := ( osc@shape=square > outlet )\nchild > outlet\n)\nwrap(tone)').shapes())
    .toEqual(['sawtooth'])
  // a definition's body, despite those of the one instantiating it
  expect(runWithArgs(tones + 'voice := ( tone > outlet )\nwrap := (\ntone := ( osc@shape=square > outlet )\nvoice > outlet\n)\nwrap').shapes())
    .toEqual(['sawtooth'])
  // local definitions see the arguments around them
  expect(runWithArgs('outer(f) := (\none := ( osc@frequency=f )\n2*one\n)\nouter(7)').freqs()).toEqual([7, 7])
  // and a definition can come after the one that uses it
  expect(runWithArgs('a := ( b )\nb := ( osc )\na').count('oscillator')).toBe(1)
})

test('arguments only go by their full name', () => {
  const r = runWithArgs('f(gainer) := ( gain > gainer )\nf(osc)')
  expect([r.count('gain'), r.count('oscillator')]).toEqual([1, 1])
})

test('$argument selects what was created from it, and its type does not', () => {
  const targets = (line: string) => {
    const r = runWithArgs(`duo(a, b) := (\na\nb:right\nosc:own\ngain > frequency{ ${line}\n)\nduo(osc@frequency=1, osc@frequency=2)`)
    const gain = r.nodes.find(n => n.name == 'gain')!.id
    return r.edges.filter(e => e.src == `${gain}.output`).map(e => r.nodes.filter(n => n.name == 'oscillator').findIndex(n => e.dst == `${n.id}.frequency`))
  }
  expect(targets('$a')).toEqual([0])
  expect(targets('$b')).toEqual([1])
  expect(targets('$osc')).toEqual([2])
  expect(targets('$:right')).toEqual([1])
})

test('value arguments: numbers, notes, units and symbols', () => {
  const voice = 'voice(f, s) := ( osc@frequency=f@shape=s > filter@frequency=f*2 > outlet )\n'
  const r = runWithArgs(voice + 'voice(A4, saw)')
  expect(r.freqs()[0]).toBeCloseTo(440)
  expect(r.freqs('filter')[0]).toBeCloseTo(880)
  expect(r.shapes()).toEqual(['sawtooth'])
  // the field can't show `f`, which means nothing out of the body
  expect(r.written()).toEqual([undefined])
  expect(runWithArgs(voice + '2*voice(n*100, square)').freqs()).toEqual([100, 200])
})

test('an argument can be a count', () => {
  const poly = 'poly(voice, count) := ( count*voice > outlet )\n'
  expect(runWithArgs(poly + 'poly(osc, 3)').count('oscillator')).toBe(3)
  expect(failure(poly + 'poly(osc, 1.5)')).toContain('whole number')
  expect(failure(poly + 'poly(osc, gain)')).toContain('whole number')
  expect(failure('many*osc')).toContain('"many"')
})

test('`@name=` sets a definition\'s argument, as it sets a module\'s param', () => {
  const defs = 'voice(frequency, cutoff) := ( osc@freq=frequency > filter@freq=cutoff > outlet )\nharmonics(child) := ( 2*child@freq=n*110 )\n'
  expect(runWithArgs(defs + 'voice(220)@cutoff=800').freqs()).toEqual([220])
  const r = runWithArgs(defs + 'harmonics(voice@cutoff=800)')
  expect([r.freqs(), r.freqs('filter')]).toEqual([[110, 220], [800, 800]])
  expect(runWithArgs(defs + 'harmonics(voice(50, 800))').freqs()).toEqual([110, 220])
})

test('arguments pass through nested definitions', () => {
  const r = runWithArgs('twice(x) := ( 2*x > outlet )\ntwice(twice(osc@frequency=5))')
  expect(r.freqs()).toEqual([5, 5, 5, 5])
  expect(runWithArgs('twice(x) := ( 2*x )\nmore(x, f) := ( twice(x@frequency=f) )\nmore(osc, 9)').freqs()).toEqual([9, 9])
})

test('mistakes with arguments are reported', () => {
  const voice = 'voice(f) := ( osc@freq=f )\n'
  expect(failure(voice + 'voice')).toContain('needs a value')
  expect(failure(voice + 'voice(1, 2)')).toContain('Too many')
  expect(failure(voice + 'voice(1)@nope=2')).toContain('no argument named "nope"')
  expect(failure(voice + 'voice(gain@freq=2)')).toContain('is a module')
  expect(failure('osc(2)')).toContain('takes no arguments')
  expect(failure('f(a, a) := ( osc )')).toContain('two arguments')
  expect(failure('f(n) := ( osc )')).toContain('can\'t name an argument')
  expect(failure('f(a1) := ( osc )')).toContain('can\'t name an argument')
  expect(failure('f(x) := ( x )\nf(3)')).toContain('is a value')
  expect(failure('f(x) := ( x(2) )\nf(osc)')).toContain('is an argument')
  expect(failure('f(x) := ( 2*x@x=f )\nf(f)')).toContain('too deep')
})
