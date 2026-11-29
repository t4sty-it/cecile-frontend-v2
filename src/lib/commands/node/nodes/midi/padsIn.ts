import { Node } from "../../node"
import { ParamData } from "@/data/Param"
import { MidiMessage, velocityToGain } from "@/lib/midi/message"
import { MidiInputNode, channelParamData, deviceParamData } from "./base"

const PADS = 4
// pad controllers and General MIDI drums usually start at note 36
const FIRST_NOTE = 36

// One velocity outlet per pad: velocityN follows the velocity of noteN while
// it's held, and drops to 0 on its note-off.
export const midiPadsIn: Node = {
  category: 'MIDI',
  params: () => [
    deviceParamData,
    channelParamData,
    ...Array.from({ length: PADS }, (_, i): ParamData =>
      ({ name: `note${i + 1}`, type: 'param', dataType: 'number', value: FIRST_NOTE + i })),
    ...Array.from({ length: PADS }, (_, i): ParamData =>
      ({ name: `velocity${i + 1}`, type: 'output', dataType: 'signal' })),
  ],

  build: actx => new MidiPadsIn(actx)
}

class MidiPadsIn extends MidiInputNode {

  private channel = this.createFilterParam()
  private notes = Array.from({ length: PADS }, () => this.createOutput())
  private velocities = Array.from({ length: PADS }, () => this.createOutput())

  constructor(actx: AudioContext) {
    super(actx)

    this.params = {
      device: this.deviceParam,
      channel: this.channel.param,
      ...Object.fromEntries(this.notes.map((n, i) => [`note${i + 1}`, n.offset])),
      ...Object.fromEntries(this.velocities.map((v, i) => [`velocity${i + 1}`, v])),
    }
  }

  protected onMidiMessage(message: MidiMessage) {
    if (message.type !== 'noteon' && message.type !== 'noteoff') return
    if (!this.channel.matches(message.channel)) return

    const velocity = message.type === 'noteon' ? velocityToGain(message.velocity) : 0
    // several pads may listen to the same note
    this.notes.forEach((note, i) => {
      if (Math.round(note.offset.value) === message.note) this.setOutput(this.velocities[i], velocity)
    })
  }
}
