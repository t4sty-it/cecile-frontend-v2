import { DisposableProcessor } from "../../processor"

type Stage = 'idle' | 'attack' | 'decay' | 'sustain' | 'release'

// minimum segment length, keeps 0-second times click-free and avoids /0
const MIN_TIME = 0.001

export class AdsrProcessor extends DisposableProcessor {

  private level: number = 0
  private stage: Stage = 'idle'
  private gate: boolean = false
  // the gate's value while it is held, clamped to 0-1: the envelope peaks at
  // it and sustains at sustain * peak, so a velocity patched in as the gate
  // scales the whole envelope. Read every sample, so a legato velocity change
  // (gate never dropping to 0) is followed too
  private peak: number = 0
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
      const gateValue = gateChannel?.[sample] ?? 0
      const gate = gateValue > 0

      if (gate) this.peak = Math.min(gateValue, 1)
      const sustainLevel = sustain * this.peak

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
          // rises to the peak in `attack` seconds; a retrigger below the
          // current level goes straight to the decay, which brings it down
          this.level = Math.min(this.level + this.peak / attack, Math.max(this.level, this.peak))
          if (this.level >= this.peak) this.stage = 'decay'
          break
        case 'decay':
          // reaches the sustain level in `decay` seconds from the peak, or
          // from the current level when a retrigger left it above the peak
          this.level -= (Math.max(this.peak, this.level) - sustainLevel) / decay
          if (this.level <= sustainLevel) {
            this.level = sustainLevel
            this.stage = 'sustain'
          }
          break
        case 'sustain':
          // follows sustain (and velocity) changes while the gate is held
          this.level = sustainLevel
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
