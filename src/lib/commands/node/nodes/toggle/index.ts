import { CustomAudioNode } from "../../custom";
import { Node } from "../../node";
import ToggleProcessorUrl from './toggle_processor?worker&url';

export const toggle: Node = {
  category: 'Control',
  params: () => [
    {
      name: 'input',
      type: 'input',
      dataType: 'signal'
    },
    {
      name: 'threshold',
      type: 'input',
      dataType: 'number',
      value: 0
    },
    {
      name: 'gain',
      type: 'input',
      dataType: 'number',
      value: 1
    },
    {
      name: 'reset',
      type: 'input',
      dataType: 'signal'
    },
    {
      name: 'output',
      type: 'output',
      dataType: 'signal'
    }
  ],

  build: actx => new Toggle(actx)
}

class Toggle extends CustomAudioNode {

  private threshold: ConstantSourceNode
  private reset: GainNode

  constructor(actx: AudioContext) {
    super(actx)

    this.threshold = this.own(actx.createConstantSource())
    this.threshold.start()
    this.reset = this.own(actx.createGain())

    // the worklet outputs the 0/1 state; this.out's gain scales it to 0/gain
    this.createWorklet('toggle-processor', ToggleProcessorUrl, {
      numberOfInputs: 3,
      numberOfOutputs: 1
    })
    .then(n => {
      this.in.connect(n, 0, 0)
      this.threshold.connect(n, 0, 1)
      this.reset.connect(n, 0, 2)
      n.connect(this.out)
    })

    this.params = ({
      input: this.in,
      threshold: this.threshold.offset,
      gain: this.out.gain,
      reset: this.reset,
      output: this.out
    })
  }
}
