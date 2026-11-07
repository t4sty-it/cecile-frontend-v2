import { describe, expect, test } from "bun:test"
import { Voices, noteOff, noteOn, voicesOf } from "./voices"

const play = (state: Voices, ...events: [string, number][]) =>
  events.reduce<[Voices, number[]]>(([s, idxs], [type, note]) => {
    const [next, idx] = type === 'on' ? noteOn(s, note, 100) : noteOff(s, note)
    return [next, [...idxs, idx]]
  }, [state, []])

describe("voice allocation", () => {
  test("spreads simultaneous notes over free voices", () => {
    const [, idxs] = play(voicesOf(4), ['on', 60], ['on', 64], ['on', 67])
    expect(idxs).toEqual([0, 1, 2])
  })

  test("releasing keeps the note, zeroes the velocity", () => {
    const [state, idxs] = play(voicesOf(2), ['on', 60], ['off', 60])
    expect(idxs).toEqual([0, 0])
    expect(state.voices[0]).toMatchObject({ note: 60, velocity: 0, held: false })
  })

  test("reuses the voice released longest ago", () => {
    const [, idxs] = play(voicesOf(3),
      ['on', 60], ['on', 62], ['on', 64],
      ['off', 62], ['off', 60],
      ['on', 65],
    )
    expect(idxs.at(-1)).toBe(1)
  })

  test("a repeated note goes back to its own voice", () => {
    const [, idxs] = play(voicesOf(3), ['on', 60], ['on', 62], ['off', 60], ['on', 60])
    expect(idxs.at(-1)).toBe(0)
  })

  test("steals the oldest held voice when all are busy", () => {
    const [state, idxs] = play(voicesOf(2), ['on', 60], ['on', 62], ['on', 64])
    expect(idxs.at(-1)).toBe(0)
    expect(state.voices.map(v => v.note)).toEqual([64, 62])
  })

  test("a stolen note's note-off doesn't release its new owner", () => {
    const [state, idxs] = play(voicesOf(1), ['on', 60], ['on', 62], ['off', 60])
    expect(idxs.at(-1)).toBe(-1)
    expect(state.voices[0]).toMatchObject({ note: 62, held: true })
  })
})
