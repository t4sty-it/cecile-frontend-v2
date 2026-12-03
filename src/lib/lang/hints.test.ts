import { expect, test } from "bun:test"
import { hintsFor } from "./hints"

const names = ['oscillator', 'out', 'gain']

test('completes the last word, keeping what comes before it', () => {
  expect(hintsFor('osc > ga', names)).toEqual(['osc > gain'])
})

test('no hints for an empty input or one ending in a separator', () => {
  expect(hintsFor('', names)).toEqual([])
  expect(hintsFor('osc > ', names)).toEqual([])
})
