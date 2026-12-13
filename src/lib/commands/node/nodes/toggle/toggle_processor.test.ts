import { beforeAll, expect, test } from 'bun:test'

type Processor = {
  process(i: Float32Array[][], o: Float32Array[][]): boolean
}
let Ctor: new () => Processor

beforeAll(async () => {
  Object.assign(globalThis, {
    AudioWorkletProcessor: class { port = { onmessage: (_e: unknown) => {} } },
    registerProcessor: (_name: string, C: typeof Ctor) => { Ctor = C },
  })
  await import('./toggle_processor')
})

// runs one sample per value of `input`, returning the output for each
function run(p: Processor, input: number[], { threshold = 0, reset = [] as number[] } = {}) {
  const out = [new Float32Array(input.length)]
  p.process([
    [Float32Array.from(input)],
    [new Float32Array(input.length).fill(threshold)],
    [Float32Array.from(input, (_, i) => reset[i] ?? 0)],
  ], [out])
  return Array.from(out[0])
}

test('starts low', () => {
  expect(run(new Ctor(), [0, 0])).toEqual([0, 0])
})

test('flips on each rising edge, not while held', () => {
  expect(run(new Ctor(), [0, 1, 1, 0, 0, 1, 0, 1])).toEqual([0, 1, 1, 1, 1, 0, 0, 1])
})

test('only edges crossing threshold count', () => {
  // MIDI CC values: 40 stays under the threshold, 127 crosses it
  expect(run(new Ctor(), [0, 40, 0, 127, 0], { threshold: 64 })).toEqual([0, 0, 0, 1, 1])
})

test('reset holds the output low and wins over the input', () => {
  const p = new Ctor()
  expect(run(p, [1, 1, 0, 1, 0], { reset: [0, 1, 1, 1] })).toEqual([1, 0, 0, 0, 0])
  // the edge during reset was swallowed; the next one turns it on again
  expect(run(p, [1])).toEqual([1])
})

test('keeps its state across blocks', () => {
  const p = new Ctor()
  run(p, [1, 0])
  expect(run(p, [0, 1])).toEqual([1, 0])
})
