import { CustomAudioNode } from "../custom";
import { Node } from "../node";

// The curve covers inputs in [-RANGE, RANGE]: the signal is scaled down by
// RANGE before the WaveShaperNode (whose curve spans [-1, 1]), so `drive`
// can push it well past 1 and the folding shapes keep folding
const RANGE = 16
const CURVE_SIZE = 2 * 8192 + 1

type Shape = 'soft' | 'hard' | 'cubic' | 'fold' | 'sine' | 'rectify'

const SHAPES: Record<Shape, (x: number) => number> = {
  soft: x => Math.tanh(x),
  hard: x => Math.max(-1, Math.min(1, x)),
  // x - x³/3, scaled to reach ±1 at |x| = 1, flat beyond
  cubic: x => Math.abs(x) < 1 ? 1.5 * (x - x * x * x / 3) : Math.sign(x),
  // triangle fold: reflects back every time it hits ±1
  fold: x => {
    const t = (x + 1) / 4
    return 4 * Math.abs(t - Math.floor(t + 0.5)) - 1
  },
  sine: x => Math.sin(x * Math.PI / 2),
  rectify: x => Math.abs(x),
}

const curves: Partial<Record<Shape, Float32Array<ArrayBuffer>>> = {}

function curve(shape: Shape) {
  return curves[shape] ??= Float32Array.from({ length: CURVE_SIZE }, (_, i) =>
    SHAPES[shape]((i / (CURVE_SIZE - 1) * 2 - 1) * RANGE)
  )
}

export const waveshaper: Node = {
  category: 'Processors',
  params: () => [
    { name: 'input', type: 'input', dataType: 'signal' },
    {
      name: 'shape',
      options: [
        {label: 'Soft (tanh)', value: 'soft'},
        {label: 'Hard clip', value: 'hard'},
        {label: 'Cubic', value: 'cubic'},
        {label: 'Fold', value: 'fold'},
        {label: 'Sine fold', value: 'sine'},
        {label: 'Rectify', value: 'rectify'},
      ],
      dataType: 'string',
      type: 'input',
      value: 'soft'
    },
    // gain before the curve
    { name: 'drive', type: 'input', dataType: 'number', min: 0, max: RANGE, value: 1 },
    {
      name: 'oversample',
      options: [
        {label: 'None', value: 'none'},
        {label: '2x', value: '2x'},
        {label: '4x', value: '4x'},
      ],
      dataType: 'string',
      type: 'param',
      value: '2x'
    },
    { name: 'output', type: 'output', dataType: 'signal' },
  ],

  build: actx => new Waveshaper(actx)
}

class Waveshaper extends CustomAudioNode {

  constructor(actx: AudioContext) {
    super(actx)

    const drive = this.own(new GainNode(actx, { gain: 1 }))
    const scale = this.own(new GainNode(actx, { gain: 1 / RANGE }))
    const ws = this.own(new WaveShaperNode(actx, { curve: curve('soft'), oversample: '2x' }))

    this.in.connect(drive)
    drive.connect(scale)
    scale.connect(ws)
    ws.connect(this.out)

    let shape: Shape = 'soft'

    this.params = {
      input: this.in,
      shape: {
        get value() { return shape },
        set value(v: string) {
          if (!(v in SHAPES)) return
          shape = v as Shape
          ws.curve = curve(shape)
        }
      },
      drive: drive.gain,
      oversample: {
        get value() { return ws.oversample },
        set value(v: OverSampleType) { ws.oversample = v }
      },
      output: this.out,
    }
  }
}
