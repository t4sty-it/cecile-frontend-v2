import { Node } from "../../node"
import { ParamData } from "@/data/Param"
import { MidiMessage, noteToFrequency, pitchBendToSemitones, velocityToGain } from "@/lib/midi/message"
import { Voices, noteOff, noteOn, voicesOf } from "@/lib/midi/voices"
import { MidiInputNode, channelParamData, deviceParamData } from "./base"

// Polyphonic note input: allocates incoming notes over `count` voices, each
// with its own frequencyN/velocityN outlets, meant to be wired one-to-one into
// copies of a voice, e.g. `polynote4 }frequency = frequency{ 4*voice`.
// The outlet count is fixed per module type because params() takes no args.
function polyNoteIn(count: number): Node {
  const outlets = Array.from({ length: count }, (_, i): ParamData[] => [
    { name: `frequency${i + 1}`, type: 'output', dataType: 'signal' },
    { name: `velocity${i + 1}`, type: 'output', dataType: 'signal' },
  ]).flat()

  return {
    category: 'MIDI',
    params: () => [
      deviceParamData,
      channelParamData,
      { name: 'pitchRange', type: 'param', dataType: 'number', value: 2 },
      ...outlets,
    ],

    build: actx => new MidiPolyNoteIn(actx, count)
  }
}

export const midiPolyNoteIn4 = polyNoteIn(4)
export const midiPolyNoteIn8 = polyNoteIn(8)

class MidiPolyNoteIn extends MidiInputNode {

  private channel = this.createFilterParam()
  private pitchRange = this.createOutput()
  private frequencies: ConstantSourceNode[]
  private velocities: ConstantSourceNode[]
  private state: Voices
  private bend = 0

  constructor(actx: AudioContext, count: number) {
    super(actx)

    this.state = voicesOf(count)
    this.frequencies = Array.from({ length: count }, () => this.createOutput())
    this.velocities = Array.from({ length: count }, () => this.createOutput())

    this.params = {
      device: this.deviceParam,
      channel: this.channel.param,
      pitchRange: this.pitchRange.offset,
      ...Object.fromEntries(this.frequencies.map((f, i) => [`frequency${i + 1}`, f])),
      ...Object.fromEntries(this.velocities.map((v, i) => [`velocity${i + 1}`, v])),
    }
  }

  protected onMidiMessage(message: MidiMessage) {
    if (message.type !== 'noteon' && message.type !== 'noteoff' && message.type !== 'pitchbend') return
    if (!this.channel.matches(message.channel)) return

    // bend applies to the whole channel, so every voice follows it,
    // releasing ones included
    if (message.type === 'pitchbend') {
      this.bend = message.value
      this.state.voices.forEach((_, i) => this.updateFrequency(i))
      return
    }

    const [state, idx] = message.type === 'noteon'
      ? noteOn(this.state, message.note, message.velocity)
      : noteOff(this.state, message.note)
    this.state = state
    if (idx < 0) return

    this.updateFrequency(idx)
    this.setOutput(this.velocities[idx], velocityToGain(state.voices[idx].velocity))
  }

  private updateFrequency(idx: number) {
    const { note } = this.state.voices[idx]
    if (note == null) return
    const semitones = pitchBendToSemitones(this.bend, this.pitchRange.offset.value)
    this.setOutput(this.frequencies[idx], noteToFrequency(note) * Math.pow(2, semitones / 12))
  }
}
