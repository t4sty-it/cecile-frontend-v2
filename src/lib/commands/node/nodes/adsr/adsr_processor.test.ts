import { beforeAll, expect, test } from 'bun:test'

type Processor = {
  process(i: Float32Array[][], o: Float32Array[][], p: Record<string, Float32Array>): boolean
}
let Ctor: new () => Processor

// 1000 samples per second: times in seconds map to samples * 1000
const SR = 1000

beforeAll(async () => {
  Object.assign(globalThis, {
    sampleRate: SR,
    AudioWorkletProcessor: class { port = { onmessage: (_e: unknown) => {} } },
    registerProcessor: (_name: string, C: typeof Ctor) => { Ctor = C },
  })
  await import('./adsr_processor')
})

type Params = { attack: number, decay: number, sustain: number, release: number }
const PARAMS: Params = { attack: 0.01, decay: 0.01, sustain: 0.5, release: 0.01 }

// runs one sample per value of `gate`, returning the output for each
function run(p: Processor, gate: number[], params: Params = PARAMS) {
  const out = [new Float32Array(gate.length)]
  p.process([[Float32Array.from(gate)]], [out], Object.fromEntries(
    Object.entries(params).map(([k, v]) => [k, new Float32Array([v])])))
  return Array.from(out[0])
}

const held = (value: number, n: number) => new Array<number>(n).fill(value)

test('full gate peaks at 1 and sustains at sustain', () => {
  const out = run(new Ctor(), held(1, 40))
  expect(Math.max(...out)).toBeCloseTo(1)
  expect(out.at(-1)).toBeCloseTo(0.5)
})

test('gate below 1 scales peak and sustain by it', () => {
  const out = run(new Ctor(), held(0.4, 40))
  expect(Math.max(...out)).toBeCloseTo(0.4)
  // attack takes the same time whatever the velocity
  expect(out.indexOf(Math.max(...out))).toBe(9)
  expect(out.at(-1)).toBeCloseTo(0.2)
})

test('gate above 1 is clamped', () => {
  expect(Math.max(...run(new Ctor(), held(127, 40)))).toBeCloseTo(1)
})

test('release falls to 0 from the scaled sustain', () => {
  const p = new Ctor()
  run(p, held(0.4, 40))
  const out = run(p, held(0, 20))
  expect(out[0]).toBeLessThan(0.2)
  expect(out.at(-1)).toBe(0)
})

test('retrigger at a lower velocity decays down to the new sustain', () => {
  const p = new Ctor()
  run(p, held(1, 12)) // just past the peak
  run(p, [0])
  const out = run(p, held(0.2, 40))
  expect(Math.max(...out)).toBeLessThanOrEqual(1)
  expect(out.at(-1)).toBeCloseTo(0.1)
})

test('legato velocity change is followed while held', () => {
  const p = new Ctor()
  run(p, held(1, 40))
  expect(run(p, held(0.6, 5)).at(-1)).toBeCloseTo(0.3)
})

test('sustain = 1 holds at the peak', () => {
  const out = run(new Ctor(), held(0.7, 40), { ...PARAMS, sustain: 1 })
  expect(out.at(-1)).toBeCloseTo(0.7)
})
