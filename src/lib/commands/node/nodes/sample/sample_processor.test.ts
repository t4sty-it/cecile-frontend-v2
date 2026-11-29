import { beforeAll, expect, test } from 'bun:test'

// the AudioWorkletGlobalScope the processor expects
type Processor = {
  port: { onmessage: (e: { data: unknown }) => void }
  process(i: Float32Array[][], o: Float32Array[][], p: Record<string, Float32Array>): boolean
}
let Ctor: new () => Processor

beforeAll(async () => {
  Object.assign(globalThis, {
    sampleRate: 48000,
    AudioWorkletProcessor: class { port = { onmessage: (_e: unknown) => {} } },
    registerProcessor: (_name: string, C: typeof Ctor) => { Ctor = C },
  })
  await import('./sample_processor')
})

const BLOCK = 128
// a 4-sample file of ones, so each pass at speed 1 lasts 4 samples
const LEN = 4

function processor() {
  const p = new Ctor()
  p.port.onmessage({ data: { channel: new Float32Array(LEN).fill(1), sampleRate: 48000 } })
  return p
}

function run(p: Processor, shots: number, restartAt?: number) {
  const out = [new Float32Array(BLOCK)]
  const restart = new Float32Array(BLOCK)
  if (restartAt != undefined) restart.fill(1, restartAt)
  p.process([], [out], {
    speed: Float32Array.of(1),
    restart,
    position: Float32Array.of(0),
    shots: Float32Array.of(shots),
  })
  return out[0]
}

const sounding = (out: Float32Array) => out.filter(v => v != 0).length

test('shots = 0 loops without a restart', () => {
  expect(sounding(run(processor(), 0))).toBe(BLOCK)
})

test('shots > 0 waits for a restart', () => {
  expect(sounding(run(processor(), 2))).toBe(0)
})

test('shots > 0 plays n passes after a rising edge of restart, then stops', () => {
  const p = processor()
  const out = run(p, 2, 10)
  expect(sounding(out.slice(0, 10))).toBe(0)
  expect(sounding(out.slice(10))).toBe(2 * LEN)
  expect(sounding(run(p, 2))).toBe(0)
})

test('a new rising edge plays again', () => {
  const p = processor()
  run(p, 1, 0)
  // restart is still high from the last block: drop it first
  p.process([], [[new Float32Array(BLOCK)]], {
    speed: Float32Array.of(1), restart: new Float32Array(BLOCK),
    position: Float32Array.of(0), shots: Float32Array.of(1),
  })
  expect(sounding(run(p, 1, 0))).toBe(LEN)
})
