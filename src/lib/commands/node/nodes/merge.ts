import { CustomAudioNode } from "../custom";
import { Node } from "../node";

export const merge: Node = {
  category: 'Processors',
  params: () => [
    {
      name: 'left',
      dataType: 'signal',
      type: 'input',
    },

    {
      name: 'right',
      dataType: 'signal',
      type: 'input',
    },

    {
      // stereo (2 channels)
      name: 'output',
      dataType: 'signal',
      type: 'output'
    }
  ],

  build: actx => new Merge(actx)
}

// the inverse of panner's left/right outlets: two mono signals in, one
// stereo signal out
class Merge extends CustomAudioNode {
  constructor(actx: AudioContext) {
    super(actx)

    // edges connect whole nodes (no input index), so each channel gets its
    // own inlet node; explicit mono mixes a stereo signal down to (L+R)/2
    const mono = () => this.own(new GainNode(actx, {
      gain: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
    }))
    const left = mono()
    const right = mono()

    const merger = this.own(new ChannelMergerNode(actx, { numberOfInputs: 2 }))
    left.connect(merger, 0, 0)
    right.connect(merger, 0, 1)
    merger.connect(this.out)

    this.params = {
      left,
      right,
      output: this.out,
    }
  }
}
