import { DisposableProcessor } from "../../processor"

export class SampleProcessor extends DisposableProcessor {

  private data: Float32Array | null = null
  private phase = 0
  private prevRestart = 0
  private prevPosition = 0
  private rateRatio = 1
  // full passes through the file since the last restart; with shots > 0
  // playback stops once it reaches shots
  private passes = 0
  // with shots > 0, a freshly loaded file waits for a restart before playing
  private armed = false

  static get parameterDescriptors() {
    return [
      {
        name: 'speed',
        defaultValue: 0,
        automationRate: 'a-rate'
      },
      {
        name: 'restart',
        defaultValue: 0,
        automationRate: 'a-rate'
      },
      {
        name: 'position',
        defaultValue: 0,
        automationRate: 'a-rate'
      },
      {
        name: 'shots',
        defaultValue: 0,
        automationRate: 'k-rate'
      }
    ]
  }

  protected onMessage(data: unknown) {
    const msg = data as { channel?: Float32Array, sampleRate?: number }
    if (msg.channel) {
      this.data = msg.channel
      // playing back at speed=1 should preserve original pitch/duration
      // regardless of how the source file's sample rate compares to the
      // AudioContext's (`sampleRate` is the worklet global scope's rate)
      this.rateRatio = (msg.sampleRate ?? sampleRate) / sampleRate
      this.phase = 0
      this.passes = 0
      this.armed = false
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean {
    const output = outputs[0]
    const speed = parameters.speed
    const restart = parameters.restart
    const position = parameters.position
    const data = this.data
    const len = data?.length ?? 0

    // 0 (or anything below 1, or NaN) loops forever
    const rawShots = Math.floor(parameters.shots?.[0] ?? 0)
    const shots = rawShots >= 1 ? rawShots : 0

    for (let i = 0; i < output[0].length; i++) {
      const curRestart = restart[restart.length > 1 ? i : 0]
      if (this.prevRestart <= 0 && curRestart > 0) {
        this.phase = 0
        this.passes = 0
        this.armed = true
      }
      this.prevRestart = curRestart

      const curPosition = position[position.length > 1 ? i : 0]
      if (curPosition != this.prevPosition) {
        const wrapped = ((curPosition % 1) + 1) % 1
        this.phase = wrapped * len
      }
      this.prevPosition = curPosition

      const playing = shots == 0 || (this.armed && this.passes < shots)

      let sample = 0
      if (data && len > 0 && playing) {
        const i0 = Math.floor(this.phase)
        const i1 = (i0 + 1) % len
        const frac = this.phase - i0
        sample = data[i0] * (1 - frac) + data[i1] * frac

        const next = this.phase + speed[speed.length > 1 ? i : 0] * this.rateRatio
        // each wrap, forwards or backwards, completes a pass
        if (shots > 0) this.passes += Math.abs(Math.floor(next / len))
        this.phase = ((next % len) + len) % len
      }

      for (let chn = 0; chn < output.length; chn++) output[chn][i] = sample
    }

    return this.alive
  }
}

registerProcessor("sample-processor", SampleProcessor)
