import { CustomAudioNode } from "../../custom";
import { Node } from "../../node";
import ClipProcessorUrl from './clip_processor?worker&url'

export const clip: Node = {
  category: 'Processors',
  params: () => [
    {
      name: 'input',
      type: 'input',
      dataType: 'signal'
    },
    {
      name: 'min',
      type: 'param',
      dataType: 'number',
      value: 0
    },
    {
      name: 'max',
      type: 'param',
      dataType: 'number',
      value: 1
    },
    {
      name: 'output',
      type: 'output',
      dataType: 'signal'
    },
  ],

  build: actx => new Clip(actx)
}

const BOUNDS = ['min', 'max'] as const

class Clip extends CustomAudioNode {

  constructor(actx: AudioContext) {
    super(actx)

    // bounds are worklet params fed by constant sources, so they can be both
    // set and modulated by a signal (a GainNode with no input would be silent)
    const sources = Object.fromEntries(BOUNDS.map(name => {
      const src = this.own(actx.createConstantSource())
      src.offset.value = 0
      src.start()
      return [name, src]
    })) as Record<typeof BOUNDS[number], ConstantSourceNode>

    this.createWorklet('clip-processor', ClipProcessorUrl)
    .then(n => {
      this.in.connect(n)
      n.connect(this.out)
      BOUNDS.forEach(name => sources[name].connect(n.parameters.get(name)!))
    })

    this.params = {
      input: this.in,
      output: this.out,
      min: sources.min.offset,
      max: sources.max.offset,
    }
  }
}