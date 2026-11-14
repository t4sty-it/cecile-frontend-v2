import { CustomAudioNode } from "../custom";
import { Node } from "../node";

export const panner: Node = {
  category: 'Processors',
  params: () => [
    {
      name: 'input',
      dataType: 'signal',
      type: 'input',
    },

    {
      // -1 = hard left, 0 = center, 1 = hard right
      name: 'pan',
      dataType: 'number',
      type: 'input',
      min: -1,
      max: 1,
      value: 0
    },

    {
      // stereo (2 channels)
      name: 'output',
      dataType: 'signal',
      type: 'output'
    },

    {
      name: 'left',
      dataType: 'signal',
      type: 'output'
    },

    {
      name: 'right',
      dataType: 'signal',
      type: 'output'
    }
  ],

  build: actx => new Panner(actx)
}

class Panner extends CustomAudioNode {
  constructor(actx: AudioContext) {
    super(actx)

    // equal-power pan for a mono input, balance for a stereo one
    const p = this.own(new StereoPannerNode(actx, { pan: 0 }))
    this.in.connect(p)
    p.connect(this.out)

    // edges connect whole nodes (no output index), so each mono channel
    // gets its own single-channel node to act as an outlet
    const split = this.own(new ChannelSplitterNode(actx, { numberOfOutputs: 2 }))
    const mono = () => this.own(new GainNode(actx, {
      gain: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
    }))
    const left = mono()
    const right = mono()
    p.connect(split)
    split.connect(left, 0)
    split.connect(right, 1)

    this.params = {
      input: this.in,
      pan: p.pan,
      output: this.out,
      left,
      right,
    }
  }
}
