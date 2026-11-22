import { Param } from "@/data/Param"
import { AudioFileValue, AudioValue, CustomAudioNode } from "@/lib/commands/node/custom"

// Stands in for a node whose module can't run (not loaded, failed, blocked):
// it accepts the node's params and wires and makes no sound, so the rest of
// the patch keeps playing and the node's data is kept as it was.
export class Placeholder extends CustomAudioNode {
  constructor(actx: AudioContext, params: Param[]) {
    super(actx)

    const value = (): AudioValue => {
      let v = ''
      return { get value() { return v }, set value(x: string) { v = x } }
    }
    const file: AudioFileValue = { setFile: () => {} }

    this.params = Object.fromEntries(params.map(p => [
      p.name,
      p.dataType == 'signal' ? this.own(new GainNode(actx, { gain: 0 }))
      : p.dataType == 'number' ? this.own(new GainNode(actx, { gain: 0 })).gain
      : p.dataType == 'file' ? file
      : value(),
    ]))
  }
}
