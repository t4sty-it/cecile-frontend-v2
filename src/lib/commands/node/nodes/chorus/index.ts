import { CustomAudioNode } from "../../custom";
import { Node } from "../../node";
import ChorusProcessorUrl from './chorus_processor?worker&url'

export const chorus: Node = {
  category: 'Processors',
  params: () => [
    { name: 'input', type: 'input', dataType: 'signal' },
    // LFO speed, in Hz
    { name: 'rate', type: 'input', dataType: 'number', unit: 'hz', min: 0, max: 10, value: 0.5 },
    // how far the delay swings around `delay`, in ms
    { name: 'depth', type: 'input', dataType: 'number', unit: 'ms', min: 0, max: 20, value: 3 },
    // center delay, in ms
    { name: 'delay', type: 'input', dataType: 'number', unit: 'ms', min: 0, max: 50, value: 15 },
    { name: 'feedback', type: 'input', dataType: 'number', min: -0.95, max: 0.95, value: 0 },
    { name: 'mix', type: 'input', dataType: 'number', min: 0, max: 1, value: 0.5 },
    {
      // stereo (2 channels)
      name: 'output',
      type: 'output',
      dataType: 'signal'
    },
  ],

  build: actx => new Chorus(actx)
}

const KNOBS = ['rate', 'depth', 'delay', 'feedback', 'mix'] as const

class Chorus extends CustomAudioNode {

  constructor(actx: AudioContext) {
    super(actx)

    const sources = Object.fromEntries(KNOBS.map(name => {
      const src = this.own(actx.createConstantSource())
      src.offset.value = 0
      src.start()
      return [name, src]
    })) as Record<typeof KNOBS[number], ConstantSourceNode>

    this.createWorklet('chorus-processor', ChorusProcessorUrl, { outputChannelCount: [2] })
    .then(n => {
      this.in.connect(n)
      n.connect(this.out)
      KNOBS.forEach(name => sources[name].connect(n.parameters.get(name)!))
    })

    this.params = {
      input: this.in,
      rate: sources.rate.offset,
      depth: sources.depth.offset,
      delay: sources.delay.offset,
      feedback: sources.feedback.offset,
      mix: sources.mix.offset,
      output: this.out,
    }
  }
}
