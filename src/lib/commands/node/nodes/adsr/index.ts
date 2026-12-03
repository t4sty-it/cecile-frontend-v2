import { CustomAudioNode } from "../../custom";
import { Node } from "../../node";
import AdsrProcessorUrl from './adsr_processor?worker&url';

export const adsr: Node = {
  category: 'Control',
  params: () => [
    {
      name: 'input',
      type: 'input',
      dataType: 'signal'
    },
    {
      name: 'attack',
      unit: 's',
      type: 'input',
      dataType: 'number',
      value: 0.01
    },
    {
      name: 'decay',
      unit: 's',
      type: 'input',
      dataType: 'number',
      value: 0.1
    },
    {
      name: 'sustain',
      type: 'input',
      dataType: 'number',
      value: 0.7
    },
    {
      name: 'release',
      unit: 's',
      type: 'input',
      dataType: 'number',
      value: 0.3
    },
    {
      name: 'output',
      type: 'output',
      dataType: 'signal'
    }
  ],

  build: actx => new Adsr(actx)
}

const STAGE_PARAMS = ['attack', 'decay', 'sustain', 'release'] as const

class Adsr extends CustomAudioNode {

  constructor(actx: AudioContext) {
    super(actx)

    const sources = Object.fromEntries(STAGE_PARAMS.map(name => {
      const src = this.own(actx.createConstantSource())
      src.offset.value = 0
      src.start()
      return [name, src]
    })) as Record<typeof STAGE_PARAMS[number], ConstantSourceNode>

    this.createWorklet('adsr-processor', AdsrProcessorUrl, { outputChannelCount: [1] })
    .then((n) => {
      this.in.connect(n)
      n.connect(this.out)
      STAGE_PARAMS.forEach(name => sources[name].connect(n.parameters.get(name)!))
    })

    this.params = {
      input: this.in,
      output: this.out,
      ...Object.fromEntries(STAGE_PARAMS.map(name => [name, sources[name].offset]))
    }
  }

}
