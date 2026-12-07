import { DisposableProcessor } from "../../processor"

declare const sampleRate: number

export class ClockProcessor extends DisposableProcessor {

  private phase = 0

  static get parameterDescriptors() {
    return [
      {
        // the actual value always arrives via the connected ConstantSourceNode
        // (AudioParam automation is additive, so this must stay 0)
        name: 'bpm',
        defaultValue: 0,
        minValue: 0,
        automationRate: 'a-rate'
      },
      {
        name: 'pulseWidth',
        defaultValue: 0,
        minValue: 0,
        maxValue: 1,
        automationRate: 'a-rate'
      }
    ]
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean {
    const output = outputs[0]
    const bpm = parameters.bpm
    const pulseWidth = parameters.pulseWidth
    const numSamples = output[0]?.length ?? 0

    for (let sample = 0; sample < numSamples; sample++) {
      const curBpm = bpm.length > 1 ? bpm[sample] : bpm[0]
      const curPulseWidth = pulseWidth.length > 1 ? pulseWidth[sample] : pulseWidth[0]
      const freq = curBpm / 60
      // a stopped clock (0 bpm) is low: its phase never moves, so it would
      // otherwise hold whatever it stopped on, high when starting at phase 0
      const value = freq > 0 && this.phase < curPulseWidth ? 1 : 0

      for (let chn = 0; chn < output.length; chn++) {
        output[chn][sample] = value
      }

      this.phase = (this.phase + freq / sampleRate) % 1
    }

    return this.alive
  }
}

registerProcessor('clock-processor', ClockProcessor)
