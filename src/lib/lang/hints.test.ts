import { expect, test } from "bun:test"
import { ParamData } from "@/data/Param"
import { HintContext, hintsFor } from "./hints"

const params: Record<string, ParamData[]> = {
  oscillator: [
    { name: 'shape', type: 'input', dataType: 'string', options: [{ label: 'Sine', value: 'sine' }, { label: 'Sawtooth', value: 'sawtooth' }] },
    { name: 'frequency', type: 'input', dataType: 'number' },
    { name: 'output', type: 'output', dataType: 'signal' },
  ],
  gain: [
    { name: 'input', type: 'input', dataType: 'signal' },
    { name: 'gain', type: 'input', dataType: 'number' },
    { name: 'output', type: 'output', dataType: 'signal' },
  ],
  out: [{ name: 'input', type: 'input', dataType: 'signal' }],
}

const ctx: HintContext = {
  names: ['voice', 'oscillator', 'out', 'gain'],
  paramsOf: name => params[name],
  nodes: [{ name: 'gain', label: 'vca' }],
}

test('completes the last word, keeping what comes before it', () => {
  expect(hintsFor('osc > ga', ctx)).toEqual(['osc > gain'])
})

test('no hints for an empty input or one ending in a separator', () => {
  expect(hintsFor('', ctx)).toEqual([])
  expect(hintsFor('osc > ', ctx)).toEqual([])
})

test('`@` lists the settable params of the term it follows', () => {
  expect(hintsFor('osc @', ctx)).toEqual(['osc @shape', 'osc @frequency'])
  expect(hintsFor('3*osc:lfo @fr', ctx)).toEqual(['3*osc:lfo @frequency'])
  expect(hintsFor('osc @frequency=440 > gain @', ctx)).toEqual(['osc @frequency=440 > gain @gain'])
})

test('`@name=` lists the options of that param', () => {
  expect(hintsFor('osc @shape=', ctx)).toEqual(['osc @shape=sine', 'osc @shape=sawtooth'])
  expect(hintsFor('osc @sh=saw', ctx)).toEqual(['osc @sh=sawtooth'])
  expect(hintsFor('osc @frequency=', ctx)).toEqual([])
})

test('no hints inside a param expression', () => {
  expect(hintsFor('osc @frequency=440*n', ctx)).toEqual([])
})

test('`}` lists the outputs of the term it follows, selectors included', () => {
  expect(hintsFor('osc }', ctx)).toEqual(['osc }output'])
  expect(hintsFor('$:vca } o', ctx)).toEqual(['$:vca } output'])
})

test('a `=` connector is not a param value', () => {
  expect(hintsFor('osc @frequency=440 = ga', ctx)).toEqual(['osc @frequency=440 = gain'])
})

test('no node names for labels, counts or meta commands', () => {
  expect(hintsFor('osc:o', ctx)).toEqual([])
  expect(hintsFor('3', ctx)).toEqual([])
  expect(hintsFor('#lo', ctx)).toEqual([])
})

test('works on the current line of a program and inside a template body', () => {
  expect(hintsFor('osc\ngain @', ctx)).toEqual(['osc\ngain @gain'])
  expect(hintsFor('v := ( osc @fr', ctx)).toEqual(['v := ( osc @frequency'])
})

test('a group template has no params to hint', () => {
  expect(hintsFor('voice @', ctx)).toEqual([])
})

test('completes the arguments of a definition', () => {
  expect(hintsFor('voice(ga', ctx)).toEqual(['voice(gain'])
  expect(hintsFor('voice(osc@shape=saw, ga', ctx)).toEqual(['voice(osc@shape=saw, gain'])
  expect(hintsFor('voice(gain, osc@fr', ctx)).toEqual(['voice(gain, osc@frequency'])
})
