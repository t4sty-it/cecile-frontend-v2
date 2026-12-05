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
  await import('./quantizer_processor')
})

const C4 = 60

// distinct notes produced by sweeping the input from 0 to `range` semitones
function sweep(offset: number, skip: number, range = 24, scale?: number[]) {
  const p = new Ctor()
  if (scale) p.port.onmessage({ data: { scale } })
  const steps = range * 4
  const input = Float32Array.from({ length: steps + 1 }, (_, i) => i / 4)
  const out = [new Float32Array(input.length)]
  p.process([[input]], [out], { offset: Float32Array.of(offset), skip: Float32Array.of(skip) })
  return [...new Set(out[0])]
}

test('skip 0 snaps to every scale note', () => {
  expect(sweep(C4, 0, 12)).toEqual([60, 62, 64, 65, 67, 69, 71, 72])
})

test('skip 1 keeps every other scale note from offset', () => {
  // C4 E4 G4 B4 D5 F5 A5 C6
  expect(sweep(C4, 1, 24)).toEqual([60, 64, 67, 71, 74, 77, 81, 84])
})

test('skip 2 keeps every third scale note from offset', () => {
  // C4 F4 B4 E5 A5 D6
  expect(sweep(C4, 2, 24)).toEqual([60, 65, 71, 76, 81, 86])
})

test('pattern starts from the scale note nearest to offset', () => {
  // D4 F4 A4 C5 (E5 is too far: 74 ties between C5 and E5, and goes lower)
  expect(sweep(62, 1, 12)).toEqual([62, 65, 69, 72])
})

test('fractional or negative skip is rounded and clamped', () => {
  expect(sweep(C4, 1.2, 24)).toEqual(sweep(C4, 1, 24))
  expect(sweep(C4, -3, 12)).toEqual(sweep(C4, 0, 12))
})

test('works with other scales', () => {
  // pentatonic, skip 1 from C3: C3 E3 A3 D4 G4 C5
  expect(sweep(C4 - 12, 1, 24, [0, 2, 4, 7, 9])).toEqual([48, 52, 57, 62, 67, 72])
})

test('chromatic and whole-half scales', () => {
  expect(sweep(C4, 0, 12, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]))
    .toEqual(Array.from({ length: 13 }, (_, i) => C4 + i))
  // C D Eb F Gb Ab A B C
  expect(sweep(C4, 0, 12, [0, 2, 3, 5, 6, 8, 9, 11])).toEqual([60, 62, 63, 65, 66, 68, 69, 71, 72])
})
