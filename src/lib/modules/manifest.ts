import { ParamData } from "@/data/Param"
import { NodeCategory } from "@/lib/commands/node/node"
import { isParamUnit, PARAM_UNITS, ParamUnit } from "@/lib/lang/units"

// The `cecile` field of a module's package.json.
//
// - abstraction: `main` is a Cécile program, the body of a group, built only
//   from modules that already exist
// - worklet: `main` is a self-contained ES module calling registerProcessor;
//   the host builds the node from `params` (see ./worklet.ts)
export type Manifest = AbstractionManifest | WorkletManifest

export const API_VERSION = 1

type BaseManifest = {
  api: typeof API_VERSION,
  main: string,
}

export type AbstractionManifest = BaseManifest & {
  kind: 'abstraction',
}

export type WorkletManifest = BaseManifest & {
  kind: 'worklet',
  // the name the module passes to registerProcessor
  processor: string,
  category: NodeCategory,
  params: ParamData[],
}

export type ModuleKind = Manifest['kind']

export class ManifestError extends Error {}

const CATEGORIES: NodeCategory[] = ['Sources', 'Processors', 'Control', 'MIDI', 'Output']

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x)

// a relative path inside the package: no escaping it, no other hosts
const isPackagePath = (s: unknown): s is string =>
  typeof s === 'string' && s.length > 0 && !s.startsWith('/') && !s.includes('..') && !s.includes(':')

export function parseManifest(data: unknown): Manifest {
  if (!isObject(data)) throw new ManifestError('The package has no "cecile" field in its package.json')
  const { api, kind, main } = data
  if (api !== API_VERSION) throw new ManifestError(`Unsupported module API version ${api}: this Cécile supports ${API_VERSION}`)
  if (!isPackagePath(main)) throw new ManifestError('"main" must be a path inside the package')

  if (kind === 'abstraction') return { api, kind, main }

  if (kind === 'worklet') {
    const { processor, category = 'Processors', params } = data
    if (typeof processor !== 'string' || processor.length == 0) throw new ManifestError('"processor" must be the registered processor name')
    if (!CATEGORIES.includes(category as NodeCategory)) throw new ManifestError(`"category" must be one of ${CATEGORIES.join(', ')}`)
    if (!Array.isArray(params)) throw new ManifestError('"params" must be a list')
    return { api, kind, main, processor, category: category as NodeCategory, params: params.map(parseParam) }
  }

  throw new ManifestError(`Unknown module kind "${kind}"`)
}

// the subset of ParamData a worklet module can declare: signal inlets and
// outlets, numbers (fed to the processor as AudioParams) and strings (posted
// to it as messages)
function parseParam(p: unknown, idx: number): ParamData {
  const where = `param ${idx + 1}`
  if (!isObject(p)) throw new ManifestError(`${where} is not an object`)
  const { name, type, dataType, value, min, max, options, unit } = p
  if (typeof name !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(name))
    throw new ManifestError(`${where}: "name" must be an identifier`)

  const fail = (msg: string): never => { throw new ManifestError(`param "${name}": ${msg}`) }
  const optNumber = (x: unknown, key: string) => {
    if (x !== undefined && typeof x !== 'number') fail(`"${key}" must be a number`)
    return x as number | undefined
  }
  const optUnit = (x: unknown) => {
    if (x !== undefined && !isParamUnit(x)) fail(`"unit" must be one of ${PARAM_UNITS.join(", ")}`)
    return x as ParamUnit | undefined
  }
  const defined = <T extends object>(o: T) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

  if (dataType === 'signal') {
    if (type !== 'input' && type !== 'output') fail('a signal is an "input" or an "output"')
    return { name, type: type as 'input' | 'output', dataType }
  }

  if (dataType === 'number') {
    if (type !== 'input' && type !== 'param') fail('a number is an "input" (patchable) or a "param"')
    return defined({
      name, type: type as 'input' | 'param', dataType,
      value: optNumber(value, 'value') ?? 0,
      min: optNumber(min, 'min'),
      max: optNumber(max, 'max'),
      unit: optUnit(unit),
    })
  }

  if (dataType === 'string') {
    if (type !== 'param') fail('a string is a "param"')
    if (options !== undefined && !(Array.isArray(options) && options.every(o =>
      isObject(o) && (typeof o.value === 'string' || typeof o.value === 'number') && typeof o.label === 'string')))
      fail('"options" must be a list of {value, label}')
    if (value !== undefined && typeof value !== 'string') fail('"value" must be a string')
    return defined({
      name, type: 'param' as const, dataType,
      value: value as string | undefined,
      options: options as ParamData['options'],
    })
  }

  return fail(`unsupported dataType "${dataType}"`)
}
