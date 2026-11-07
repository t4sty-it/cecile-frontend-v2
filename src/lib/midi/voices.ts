// Voice allocation for polyphonic MIDI input: maps incoming notes onto a fixed
// number of voices. Pure state transitions, so the audio module only has to
// write the outputs of the voice that changed.

export type Voice = {
  note: number | null,
  velocity: number,
  held: boolean,
  // when the voice last started or released a note, for picking which one
  // to reuse or steal
  since: number,
}

export type Voices = { voices: Voice[], clock: number }

export function voicesOf(count: number): Voices {
  return {
    voices: Array.from({ length: count }, () => ({ note: null, velocity: 0, held: false, since: 0 })),
    clock: 0,
  }
}

// Returns the new state and the index of the voice that now plays `note`.
// Priority: the voice already on this note (held or still releasing), then
// the free voice released longest ago (its release tail has had the most time
// to fade), then the held voice started longest ago (stolen).
export function noteOn(state: Voices, note: number, velocity: number): [Voices, number] {
  const { voices } = state
  const oldest = (pool: number[]) =>
    pool.reduce((a, b) => voices[b].since < voices[a].since ? b : a)

  const indices = voices.map((_, i) => i)
  const same = indices.find(i => voices[i].note === note)
  const free = indices.filter(i => !voices[i].held)
  const idx = same ?? (free.length > 0 ? oldest(free) : oldest(indices))

  return [update(state, idx, { note, velocity, held: true }), idx]
}

// Releases the voice holding `note`, keeping its note so the release tail
// stays at pitch. Returns -1 as the index when no voice holds it.
export function noteOff(state: Voices, note: number): [Voices, number] {
  const idx = state.voices.findIndex(v => v.held && v.note === note)
  if (idx < 0) return [state, -1]
  return [update(state, idx, { velocity: 0, held: false }), idx]
}

function update(state: Voices, idx: number, patch: Partial<Voice>): Voices {
  const clock = state.clock + 1
  return {
    voices: state.voices.map((v, i) => i === idx ? { ...v, ...patch, since: clock } : v),
    clock,
  }
}
