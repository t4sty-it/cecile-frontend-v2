import { DisposableProcessor } from "../../processor"

declare const sampleRate: number

// Freeverb (Jezar at Dreampoint, public domain): per channel, 8 parallel
// lowpass-feedback combs into 4 series all-passes. Delay lengths are tuned
// for 44.1 kHz and scaled to the actual sample rate.
const COMB_TUNING = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]
const ALLPASS_TUNING = [556, 441, 341, 225]
// the right channel's delays are this much longer, to decorrelate the sides
const STEREO_SPREAD = 23

const FIXED_GAIN = 0.015
const SCALE_DAMP = 0.4
const SCALE_ROOM = 0.28
const OFFSET_ROOM = 0.7
const ALLPASS_FEEDBACK = 0.5

const scaled = (samples: number) => Math.max(1, Math.round(samples * sampleRate / 44100))

class Comb {
  private buffer: Float32Array
  private idx = 0
  private store = 0

  constructor(size: number) {
    this.buffer = new Float32Array(size)
  }

  process(x: number, feedback: number, damp1: number, damp2: number) {
    const y = this.buffer[this.idx]
    this.store = y * damp2 + this.store * damp1
    this.buffer[this.idx] = x + this.store * feedback
    if (++this.idx >= this.buffer.length) this.idx = 0
    return y
  }
}

class Allpass {
  private buffer: Float32Array
  private idx = 0

  constructor(size: number) {
    this.buffer = new Float32Array(size)
  }

  process(x: number) {
    const b = this.buffer[this.idx]
    this.buffer[this.idx] = x + b * ALLPASS_FEEDBACK
    if (++this.idx >= this.buffer.length) this.idx = 0
    return b - x
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

class ReverbProcessor extends DisposableProcessor {

  static get parameterDescriptors() {
    // all 0: fed by ConstantSourceNodes, which would add to a non-zero default
    return ['size', 'damping', 'width', 'mix'].map(name => ({
      name,
      defaultValue: 0,
      automationRate: 'k-rate'
    }))
  }

  private combsL = COMB_TUNING.map(t => new Comb(scaled(t)))
  private combsR = COMB_TUNING.map(t => new Comb(scaled(t + STEREO_SPREAD)))
  private allpassesL = ALLPASS_TUNING.map(t => new Allpass(scaled(t)))
  private allpassesR = ALLPASS_TUNING.map(t => new Allpass(scaled(t + STEREO_SPREAD)))

  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>) {
    const input = inputs[0]
    const inL = input?.[0]
    // a mono input feeds both sides
    const inR = input?.[1] ?? inL
    const [outL, outR] = outputs[0]

    const feedback = clamp01(parameters.size[0]) * SCALE_ROOM + OFFSET_ROOM
    const damp1 = clamp01(parameters.damping[0]) * SCALE_DAMP
    const damp2 = 1 - damp1
    const width = clamp01(parameters.width[0])
    const mix = clamp01(parameters.mix[0])
    const wet1 = mix * (width / 2 + 0.5)
    const wet2 = mix * ((1 - width) / 2)
    const dry = 1 - mix

    const { combsL, combsR, allpassesL, allpassesR } = this

    for (let s = 0; s < outL.length; s++) {
      const l = inL?.[s] ?? 0
      const r = inR?.[s] ?? 0
      const x = (l + r) * FIXED_GAIN

      let yL = 0
      let yR = 0
      for (let i = 0; i < combsL.length; i++) {
        yL += combsL[i].process(x, feedback, damp1, damp2)
        yR += combsR[i].process(x, feedback, damp1, damp2)
      }
      for (let i = 0; i < allpassesL.length; i++) {
        yL = allpassesL[i].process(yL)
        yR = allpassesR[i].process(yR)
      }

      outL[s] = yL * wet1 + yR * wet2 + l * dry
      outR[s] = yR * wet1 + yL * wet2 + r * dry
    }

    return this.alive
  }
}

registerProcessor('reverb-processor', ReverbProcessor)
