// Units in param values. A literal with a unit (`40ms`, `C4`, `120bpm`) is
// converted right away into the unit its param declares, and the rest of the
// expression is plain arithmetic on numbers. There is no type checking: time,
// frequency and pitch all convert into each other (a period is 1/frequency),
// so `clock@bpm=500ms` is 120 and even `delay@time=A4` means something.
//
// A param that declares no unit gets the literal's number as written (`40ms`
// is 40), a note as its MIDI number. `%` is always a plain factor of 0.01.

// what a literal can be written in; `note` literals carry a MIDI number
export type LiteralUnit = 'ms' | 's' | 'hz' | 'bpm' | '%' | 'note'

// what a param can declare: the unit its node expects the number in
export type ParamUnit = 'ms' | 's' | 'hz' | 'bpm' | 'midi'

export const PARAM_UNITS: ParamUnit[] = ['ms', 's', 'hz', 'bpm', 'midi']

export const isParamUnit = (x: unknown): x is ParamUnit =>
  PARAM_UNITS.includes(x as ParamUnit)

export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12)
export const ftom = (f: number) => 69 + 12 * Math.log2(f / 440)

type Dimension = 'time' | 'frequency' | 'pitch'

// each unit as a scale of its dimension's base: seconds, hertz, MIDI notes
const scales: Record<Exclude<LiteralUnit | ParamUnit, '%'>, [Dimension, number]> = {
  ms: ['time', 0.001],
  s: ['time', 1],
  hz: ['frequency', 1],
  bpm: ['frequency', 1 / 60],
  note: ['pitch', 1],
  midi: ['pitch', 1],
}

const toHz = (base: number, d: Dimension) =>
  d == 'time' ? 1 / base : d == 'pitch' ? mtof(base) : base

const fromHz = (hz: number, d: Dimension) =>
  d == 'time' ? 1 / hz : d == 'pitch' ? ftom(hz) : hz

export function convert(value: number, from: LiteralUnit, to?: ParamUnit): number {
  if (from == '%') return value / 100
  if (to == null) return value

  const [fromDim, fromScale] = scales[from]
  const [toDim, toScale] = scales[to]
  const base = value * fromScale

  // same dimension: a plain rescale, so 1000ms is exactly 1s and C4 is 60
  return (fromDim == toDim ? base : fromHz(toHz(base, fromDim), toDim)) / toScale
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const LETTERS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }

// `C4` is 60, `Db7` 97, `F#2` 42, `C-1` 0
export function noteToMidi(letter: string, accidental: string | null, octave: number): number {
  const shift = accidental == '#' ? 1 : accidental == 'b' ? -1 : 0
  return (octave + 1) * 12 + LETTERS[letter.toLowerCase()] + shift
}

// the note name of a whole MIDI number, null for anything else
export function midiToNote(m: number): string | null {
  if (!Number.isInteger(m)) return null
  return NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1)
}

// how a number param's value reads in its field when there's no written text
export function formatValue(value: number, unit?: ParamUnit): string {
  if (unit == 'midi') return midiToNote(value) ?? value + ''
  return value + ''
}
