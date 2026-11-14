import { DisposableProcessor } from "../../processor"

declare const sampleRate: number

type Mode = 'phase' | 'haas' | 'comb'

// Haas: amount 1 delays the right channel by this much
const HAAS_MAX_TIME = 0.03
// Comb (Lauridsen): fixed delay; amount sets how much of it is mixed in
const COMB_TIME = 0.015

// 90° phase-difference network (Olli Niemitalo's coefficients): two chains
// of second-order all-pass sections whose outputs stay ~90° apart from about
// 20 Hz to 20 kHz (at 44.1 kHz), with path A one sample behind path B
const PATH_A = [0.6923878, 0.9360654322959, 0.9882295226860, 0.9987488452737]
const PATH_B = [0.4021921162426, 0.8561710882420, 0.9722909545651, 0.9952884791278]

// y[n] = a²·(x[n] + y[n-2]) - x[n-2]
class AllpassChain {
  private coeffs: number[]
  private x1: Float64Array
  private x2: Float64Array
  private y1: Float64Array
  private y2: Float64Array

  constructor(a: number[]) {
    this.coeffs = a.map(c => c * c)
    const n = a.length
    this.x1 = new Float64Array(n)
    this.x2 = new Float64Array(n)
    this.y1 = new Float64Array(n)
    this.y2 = new Float64Array(n)
  }

  process(x: number) {
    for (let i = 0; i < this.coeffs.length; i++) {
      const y = this.coeffs[i] * (x + this.y2[i]) - this.x2[i]
      this.x2[i] = this.x1[i]
      this.x1[i] = x
      this.y2[i] = this.y1[i]
      this.y1[i] = y
      x = y
    }
    return x
  }
}

class WidenerProcessor extends DisposableProcessor {

  static get parameterDescriptors() {
    return [
      {
        // 0: fed by a ConstantSourceNode, which would add to a non-zero default
        name: 'amount',
        defaultValue: 0,
        automationRate: 'a-rate'
      }
    ]
  }

  private mode: Mode = 'phase'

  private pathA = new AllpassChain(PATH_A)
  private pathB = new AllpassChain(PATH_B)
  private aPrev = 0

  // ring buffer for the haas and comb delays
  private buffer = new Float32Array(Math.ceil(Math.max(HAAS_MAX_TIME, COMB_TIME) * sampleRate) + 2)
  private writeIdx = 0

  protected onMessage(data: unknown) {
    const mode = (data as { mode?: Mode })?.mode
    if (mode) this.mode = mode
  }

  // linear interpolation, `samples` behind the last written sample
  private delayed(samples: number) {
    const len = this.buffer.length
    const pos = this.writeIdx - 1 - samples + len
    const i = Math.floor(pos)
    const frac = pos - i
    const s0 = this.buffer[i % len]
    const s1 = this.buffer[(i + 1) % len]
    return s0 + (s1 - s0) * frac
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>) {
    const input = inputs[0]?.[0]
    const [left, right] = outputs[0]
    const amountParam = parameters.amount
    const maxDelay = this.buffer.length - 2

    for (let s = 0; s < left.length; s++) {
      const x = input?.[s] ?? 0
      const amount = Math.max(0, Math.min(1, amountParam.length > 1 ? amountParam[s] : amountParam[0]))

      this.buffer[this.writeIdx] = x
      this.writeIdx = (this.writeIdx + 1) % this.buffer.length

      // keep the all-pass state running in every mode, so switching is clean
      const a = this.aPrev
      this.aPrev = this.pathA.process(x)
      const b = this.pathB.process(x)

      switch (this.mode) {
        case 'phase': {
          // right is shifted amount·90° against left; L+R stays flat in mono
          const theta = amount * Math.PI / 2
          left[s] = a
          right[s] = Math.cos(theta) * a + Math.sin(theta) * b
          break
        }
        case 'haas': {
          left[s] = x
          right[s] = this.delayed(Math.min(maxDelay, amount * HAAS_MAX_TIME * sampleRate))
          break
        }
        case 'comb': {
          // complementary combs: the delayed copy cancels out in L+R
          const d = amount * this.delayed(COMB_TIME * sampleRate)
          left[s] = (x + d) / (1 + amount)
          right[s] = (x - d) / (1 + amount)
          break
        }
      }
    }

    return this.alive
  }
}

registerProcessor('widener-processor', WidenerProcessor)
