import { DisposableProcessor } from "../../processor"

declare const sampleRate: number

// longest delay + depth the knobs allow, in ms
const MAX_DELAY_MS = 50
const MAX_DEPTH_MS = 20
const MAX_FEEDBACK = 0.95

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

class Line {
  private buffer = new Float32Array(Math.ceil((MAX_DELAY_MS + MAX_DEPTH_MS) * sampleRate / 1000) + 4)
  private writeIdx = 0

  // linear interpolation, `samples` behind the last written sample
  read(samples: number) {
    const len = this.buffer.length
    const pos = this.writeIdx - 1 - samples + len
    const i = Math.floor(pos)
    const frac = pos - i
    const s0 = this.buffer[i % len]
    const s1 = this.buffer[(i + 1) % len]
    return s0 + (s1 - s0) * frac
  }

  write(x: number) {
    this.buffer[this.writeIdx] = x
    if (++this.writeIdx >= this.buffer.length) this.writeIdx = 0
  }

  get maxDelay() {
    return this.buffer.length - 3
  }
}

// One modulated delay line per side, their LFOs 90° apart, so the two sides
// detune in opposite directions and the sound spreads across the stereo field
class ChorusProcessor extends DisposableProcessor {

  static get parameterDescriptors() {
    // all 0: fed by ConstantSourceNodes, which would add to a non-zero default
    return ['rate', 'depth', 'delay', 'feedback', 'mix'].map(name => ({
      name,
      defaultValue: 0,
      automationRate: 'k-rate'
    }))
  }

  private lines = [new Line(), new Line()]
  private phase = 0

  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>) {
    const input = inputs[0]
    const inL = input?.[0]
    // a mono input feeds both sides
    const inR = input?.[1] ?? inL
    const output = outputs[0]

    const msToSamples = sampleRate / 1000
    const rate = Math.max(0, parameters.rate[0])
    const depth = clamp(parameters.depth[0], 0, MAX_DEPTH_MS) * msToSamples
    const center = clamp(parameters.delay[0], 0, MAX_DELAY_MS) * msToSamples
    const feedback = clamp(parameters.feedback[0], -MAX_FEEDBACK, MAX_FEEDBACK)
    const mix = clamp(parameters.mix[0], 0, 1)
    const dry = 1 - mix
    const inc = 2 * Math.PI * rate / sampleRate

    for (let chn = 0; chn < output.length; chn++) {
      const line = this.lines[chn]
      const src = chn == 0 ? inL : inR
      const out = output[chn]
      const offset = chn * Math.PI / 2
      const maxDelay = line.maxDelay

      for (let s = 0; s < out.length; s++) {
        const x = src?.[s] ?? 0
        const d = clamp(center + depth * Math.sin(this.phase + offset + inc * s), 1, maxDelay)
        const y = line.read(d)
        line.write(x + y * feedback)
        out[s] = x * dry + y * mix
      }
    }

    this.phase = (this.phase + inc * output[0].length) % (2 * Math.PI)

    return this.alive
  }
}

registerProcessor('chorus-processor', ChorusProcessor)
