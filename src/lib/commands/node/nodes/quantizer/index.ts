import { CustomAudioNode } from "../../custom";
import { Node } from "../../node";
import QuantizerProcessorUrl from './quantizer_processor?worker&url';
import MtofProcessorUrl from '../mtof/mtof_processor?worker&url';

const SCALES: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  'minor harmonic': [0, 2, 3, 5, 7, 8, 11],
  pentatonic: [0, 2, 4, 7, 9],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  // the octatonic / diminished scale starting with a whole tone
  'whole-half': [0, 2, 3, 5, 6, 8, 9, 11],
}

export const quantizer: Node = {
  category: 'Control',
  params: () => [
    {
      name: 'input',
      type: 'input',
      dataType: 'signal'
    },
    {
      name: 'offset',
      unit: 'midi',
      type: 'input',
      dataType: 'number',
      value: 60
    },
    {
      name: 'scale',
      type: 'param',
      dataType: 'string',
      options: [
        { label: 'Major', value: 'major' },
        { label: 'Minor harmonic', value: 'minor harmonic' },
        { label: 'Pentatonic', value: 'pentatonic' },
        { label: 'Chromatic', value: 'chromatic' },
        { label: 'Whole-half diminished', value: 'whole-half' },
      ],
      value: 'major'
    },
    {
      name: 'skip',
      type: 'input',
      dataType: 'number',
      min: 0,
      value: 0
    },
    // the quantized note as a frequency in Hz, as if through mtof
    {
      name: 'output',
      type: 'output',
      dataType: 'signal'
    },
    // the quantized note itself, in semitones (MIDI note numbers)
    {
      name: 'note',
      type: 'output',
      dataType: 'signal'
    }
  ],

  build: actx => new Quantizer(actx)
}

class Quantizer extends CustomAudioNode {

  private offset: ConstantSourceNode
  private skip: ConstantSourceNode
  private note: GainNode
  private worklet?: AudioWorkletNode
  private scaleName: string = 'major'

  constructor(actx: AudioContext) {
    super(actx)

    this.offset = this.own(actx.createConstantSource())
    this.offset.offset.value = 60
    this.offset.start()

    this.skip = this.own(actx.createConstantSource())
    this.skip.offset.value = 0
    this.skip.start()

    this.note = this.own(new GainNode(actx, { gain: 1 }))

    this.createWorklet('quantizer-processor', QuantizerProcessorUrl, {
      numberOfInputs: 1,
      numberOfOutputs: 1
    })
    .then(n => {
      this.worklet = n
      this.in.connect(n, 0, 0)
      this.offset.connect(n.parameters.get('offset')!)
      this.skip.connect(n.parameters.get('skip')!)
      n.connect(this.note)
      n.port.postMessage({ scale: SCALES[this.scaleName] })
    })

    // note -> frequency, reusing mtof's processor
    this.createWorklet('mtof-processor', MtofProcessorUrl, {
      numberOfInputs: 1,
      numberOfOutputs: 1
    })
    .then(n => {
      this.note.connect(n)
      n.connect(this.out)
    })

    const scaleParam = {} as { value: string }
    Object.defineProperty(scaleParam, 'value', {
      get: () => this.scaleName,
      set: (v: string) => {
        this.scaleName = v
        this.worklet?.port.postMessage({ scale: SCALES[v] ?? SCALES.major })
      }
    })

    this.params = ({
      input: this.in,
      offset: this.offset.offset,
      scale: scaleParam,
      skip: this.skip.offset,
      output: this.out,
      note: this.note
    })
  }
}
