import { DisposableProcessor } from "../../processor"

type Stage = 'idle' | 'attack' | 'decay' | 'sustain' | 'release'

// minimum segment length, keeps 0-second times click-free and avoids /0
const MIN_TIME = 0.001

export class AdsrProcessor extends DisposableProcessor {

  private level: number = 0
  private stage: Stage = 'idle'
  private gate: boolean = false
  // level the current release started from: the release slope is recomputed
  // from it every sample, so the envelope reaches 0 in `release` seconds from
  // whatever level it was at, and still follows `release` being modulated
  private releaseFrom: number = 0

  static get parameterDescriptors() {
    // defaults must be 0: the connected ConstantSourceNodes add their offset on top
    return ['attack', 'decay', 'sustain', 'release'].map(name => ({
      name,
      defaultValue: 0,
      minValue: 0,
      // a-rate so a signal patched into a param is followed sample by sample
      automationRate: 'a-rate'
    }))
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean {
    const gateChannel = inputs[0]?.[0]
    const output = outputs[0]
    const numSamples = output[0]?.length ?? 0

    // a-rate params come as a single value when constant over the block
    const at = (p: Float32Array, i: number) => p.length > 1 ? p[i] : p[0]

    for (let sample = 0; sample < numSamples; sample++) {
      const attack = Math.max(at(parameters.attack, sample), MIN_TIME) * sampleRate
      const decay = Math.max(at(parameters.decay, sample), MIN_TIME) * sampleRate
      const sustain = Math.min(Math.max(at(parameters.sustain, sample), 0), 1)
      const release = Math.max(at(parameters.release, sample), MIN_TIME) * sampleRate
      const gate = (gateChannel?.[sample] ?? 0) > 0

      if (gate && !this.gate) {
        // rising edge: (re)start the attack from the current level, no reset to 0
        this.stage = 'attack'
      } else if (!gate && this.gate) {
        this.stage = 'release'
        this.releaseFrom = this.level
      }
      this.gate = gate

      switch (this.stage) {
        case 'attack':
          this.level += 1 / attack
          if (this.level >= 1) {
            this.level = 1
            this.stage = 'decay'
          }
          break
        case 'decay':
          this.level -= (1 - sustain) / decay
          if (this.level <= sustain) {
            this.level = sustain
            this.stage = 'sustain'
          }
          break
        case 'sustain':
          // follows sustain changes while the gate is held
          this.level = sustain
          break
        case 'release':
          this.level -= this.releaseFrom / release
          if (this.level <= 0) {
            this.level = 0
            this.stage = 'idle'
          }
          break
        case 'idle':
          break
      }

      for (let chn = 0; chn < output.length; chn++) {
        output[chn][sample] = this.level
      }
    }

    return this.alive
  }
}

registerProcessor('adsr-processor', AdsrProcessor)
