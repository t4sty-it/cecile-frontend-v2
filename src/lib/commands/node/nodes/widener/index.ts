import { CustomAudioNode } from "../../custom";
import { Node } from "../../node";
import WidenerProcessorUrl from './widener_processor?worker&url'

export const widener: Node = {
  category: 'Processors',
  params: () => [
    {
      name: 'input',
      type: 'input',
      dataType: 'signal'
    },
    {
      name: 'mode',
      options: [
        {label: 'Phase (90°)', value: 'phase'},
        {label: 'Haas', value: 'haas'},
        {label: 'Comb', value: 'comb'},
      ],
      dataType: 'string',
      type: 'input',
      value: 'phase'
    },
    {
      name: 'amount',
      type: 'input',
      dataType: 'number',
      min: 0,
      max: 1,
      value: 0.5
    },
    {
      // stereo (2 channels)
      name: 'output',
      type: 'output',
      dataType: 'signal'
    },
  ],

  build: actx => new Widener(actx)
}

class Widener extends CustomAudioNode {

  constructor(actx: AudioContext) {
    super(actx)

    // mono in: a stereo signal is mixed down to (L+R)/2 first
    this.channelCount = 1
    this.channelCountMode = 'explicit'

    const amount = this.own(actx.createConstantSource())
    amount.offset.value = 0
    amount.start()

    // the worklet resolves asynchronously: remember the mode until it exists
    let mode = 'phase'
    let port: MessagePort | null = null

    this.createWorklet('widener-processor', WidenerProcessorUrl, { outputChannelCount: [2] })
    .then(n => {
      this.in.connect(n)
      n.connect(this.out)
      amount.connect(n.parameters.get('amount')!)
      port = n.port
      port.postMessage({ mode })
    })

    this.params = {
      input: this.in,
      mode: {
        get value() { return mode },
        set value(v: string) {
          mode = v
          port?.postMessage({ mode })
        }
      },
      amount: amount.offset,
      output: this.out,
    }
  }
}
