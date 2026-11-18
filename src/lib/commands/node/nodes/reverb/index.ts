import { CustomAudioNode } from "../../custom";
import { Node } from "../../node";
import ReverbProcessorUrl from './reverb_processor?worker&url'

export const reverb: Node = {
  category: 'Processors',
  params: () => [
    { name: 'input', type: 'input', dataType: 'signal' },
    { name: 'size', type: 'input', dataType: 'number', min: 0, max: 1, value: 0.5 },
    { name: 'damping', type: 'input', dataType: 'number', min: 0, max: 1, value: 0.5 },
    { name: 'width', type: 'input', dataType: 'number', min: 0, max: 1, value: 1 },
    { name: 'mix', type: 'input', dataType: 'number', min: 0, max: 1, value: 0.3 },
    {
      // stereo (2 channels)
      name: 'output',
      type: 'output',
      dataType: 'signal'
    },
  ],

  build: actx => new Reverb(actx)
}

const KNOBS = ['size', 'damping', 'width', 'mix'] as const

class Reverb extends CustomAudioNode {

  constructor(actx: AudioContext) {
    super(actx)

    const sources = Object.fromEntries(KNOBS.map(name => {
      const src = this.own(actx.createConstantSource())
      src.offset.value = 0
      src.start()
      return [name, src]
    })) as Record<typeof KNOBS[number], ConstantSourceNode>

    this.createWorklet('reverb-processor', ReverbProcessorUrl, { outputChannelCount: [2] })
    .then(n => {
      this.in.connect(n)
      n.connect(this.out)
      KNOBS.forEach(name => sources[name].connect(n.parameters.get(name)!))
    })

    this.params = {
      input: this.in,
      size: sources.size.offset,
      damping: sources.damping.offset,
      width: sources.width.offset,
      mix: sources.mix.offset,
      output: this.out,
    }
  }
}
