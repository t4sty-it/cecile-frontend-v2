import { test, expect } from 'bun:test'
import { convert, formatValue, midiToNote, mtof, noteToMidi } from './units'
import { evalParamInput, exec } from './exec'
import { graphOf } from '../graph'
import { valuesOf } from '../set'
import { Node } from '@/data/Node'
import { Param } from '@/data/Param'
import { ParamUnit } from './units'
import * as p from '@/data/Point'

test('notes are MIDI numbers, with a mandatory octave that can be negative', () => {
  expect(noteToMidi('C', null, 4)).toBe(60)
  expect(noteToMidi('a', null, 4)).toBe(69)
  expect(noteToMidi('D', 'b', 7)).toBe(97)
  expect(noteToMidi('F', '#', 2)).toBe(42)
  expect(noteToMidi('C', null, -1)).toBe(0)
  expect(midiToNote(61)).toBe('C#4')
  expect(midiToNote(0)).toBe('C-1')
  expect(midiToNote(60.5)).toBeNull()
})

test('units rescale within a dimension and convert across them', () => {
  expect(convert(40, 'ms', 's')).toBeCloseTo(0.04)
  expect(convert(1, 's', 'ms')).toBe(1000)
  expect(convert(120, 'bpm', 'hz')).toBe(2)
  expect(convert(500, 'ms', 'bpm')).toBeCloseTo(120)
  expect(convert(1, 's', 'bpm')).toBeCloseTo(60)
  expect(convert(69, 'note', 'hz')).toBeCloseTo(440)
  expect(convert(60, 'note', 'midi')).toBe(60)
  expect(convert(440, 'hz', 'midi')).toBeCloseTo(69)
  expect(convert(69, 'note', 's')).toBeCloseTo(1 / 440)
})

test('without a param unit a literal is taken as written, % is always a factor', () => {
  expect(convert(40, 'ms')).toBe(40)
  expect(convert(60, 'note')).toBe(60)
  expect(convert(50, '%')).toBe(0.5)
  expect(convert(50, '%', 's')).toBe(0.5)
})

function unitBuilders(): Record<string, () => [Node, Param[]]> {
  let count = 0
  const param = (id: string, name: string, unit?: ParamUnit): Param =>
    ({ id: `${id}.${name}`, dataType: 'number', name, type: 'input', parentId: id, value: 0, ...(unit && { unit }) })
  const shape = (id: string): Param => ({
    id: `${id}.shape`, dataType: 'string', name: 'shape', type: 'param', parentId: id, value: 'sine',
    options: [{ label: 'Sine', value: 'sine' }, { label: 'Notch', value: 'notch' }],
  })
  return {
    knob: () => {
      const id = `knob${count++}`
      return [{ id, name: 'knob', position: p.of(0, 0) }, [
        param(id, 'time', 's'), param(id, 'freq', 'hz'), param(id, 'bpm', 'bpm'),
        param(id, 'pitch', 'midi'), param(id, 'raw'), shape(id),
      ]]
    }
  }
}

const run = (cmd: string) => {
  const diff = exec(cmd, graphOf<Node, Param>([], [], []), unitBuilders(), p.of(0, 0), {})
  return valuesOf(diff.params)
}
const valueOf = (params: Param[], name: string) => params.find(x => x.name == name)?.value

test('a literal with a unit is converted into the param unit', () => {
  const ps = run('knob @time=40ms @freq=C4 @bpm=1s @pitch=A4 @raw=40ms')
  expect(valueOf(ps, 'time')).toBeCloseTo(0.04)
  expect(valueOf(ps, 'freq')).toBeCloseTo(mtof(60))
  expect(valueOf(ps, 'bpm')).toBeCloseTo(60)
  expect(valueOf(ps, 'pitch')).toBe(69)
  expect(valueOf(ps, 'raw')).toBe(40)
})

test('units mix with arithmetic and variables', () => {
  const ps = run('3*knob @pitch=C4+7 @time=n*10ms @bpm=(60+60)BPM @raw=50%')
  const at = (name: string) => ps.filter(x => x.name == name).map(x => x.value)
  expect(at('pitch')).toEqual([67, 67, 67])
  at('time').forEach((v, i) => expect(v as number).toBeCloseTo((i + 1) * 0.01))
  expect(at('bpm')).toEqual([120, 120, 120])
  expect(at('raw')).toEqual([0.5, 0.5, 0.5])
})

test('a note is told apart from subtraction by its mandatory octave', () => {
  expect(valueOf(run('knob @pitch=C-1'), 'pitch')).toBe(0)
  expect(valueOf(run('knob @pitch=C4-1'), 'pitch')).toBe(59)
  expect(valueOf(run('knob @pitch=Db7 @raw=F#2'), 'pitch')).toBe(97)
  expect(valueOf(run('knob @raw=F#2'), 'raw')).toBe(42)
})

test('words that only start like a note, unit or variable stay symbols', () => {
  expect(valueOf(run('knob @shape=notch'), 'shape')).toBe('notch')
  expect(() => run('knob @raw=40msx')).toThrow()
})

test('a param field accepts the same expressions, in the param unit', () => {
  expect(evalParamInput('40ms', 's')).toBeCloseTo(0.04)
  expect(evalParamInput(' C4 + 7 ', 'midi')).toBe(67)
  expect(evalParamInput('0.5')).toBe(0.5)
  expect(evalParamInput('sine')).toBeNull()
  expect(evalParamInput('4 +')).toBeNull()
  expect(formatValue(67, 'midi')).toBe('G4')
  expect(formatValue(0.04, 's')).toBe('0.04')
})

test('a minus sign negates any operand', () => {
  expect(evalParamInput('-5')).toBe(-5)
  expect(evalParamInput('-.5')).toBe(-0.5)
  expect(evalParamInput('2 * -3')).toBe(-6)
  expect(evalParamInput('-(2+3)')).toBe(-5)
  expect(evalParamInput('--2')).toBe(2)
  expect(evalParamInput('-n')).toBe(-1)
  expect(evalParamInput('-2^2')).toBe(-4)
  expect(evalParamInput('2^-1')).toBe(0.5)
  expect(evalParamInput('-40ms', 's')).toBeCloseTo(-0.04)
  expect(evalParamInput('3-1')).toBe(2)
  expect(evalParamInput('C-1', 'midi')).toBe(0)
  expect(evalParamInput('-sine')).toBeNull()
})

test('a param keeps the value as written, unless it differs per node', () => {
  const ps = run('knob @freq=C4 @time = 40ms + 2ms @raw=440')
  expect(ps.find(x => x.name == 'freq')?.written).toBe('C4')
  expect(ps.find(x => x.name == 'time')?.written).toBe('40ms + 2ms')
  expect(ps.find(x => x.name == 'raw')?.written).toBe('440')
  expect(ps.find(x => x.name == 'pitch')?.written).toBeUndefined()

  const batch = run('2*knob @time=n*10ms @shape=sine')
  batch.forEach(x => expect(x.written).toBeUndefined())
})
