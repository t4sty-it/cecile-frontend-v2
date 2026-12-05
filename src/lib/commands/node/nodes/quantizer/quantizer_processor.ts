import { DisposableProcessor } from "../../processor"

const mod = (x: number, m: number) => ((x % m) + m) % m

export class QuantizerProcessor extends DisposableProcessor {

  private scale: number[] = [0, 2, 4, 5, 7, 9, 11]

  static get parameterDescriptors() {
    return [
      {
        name: 'offset',
        defaultValue: 0,
        automationRate: 'k-rate'
      },
      {
        name: 'skip',
        defaultValue: 0,
        minValue: 0,
        automationRate: 'k-rate'
      }
    ]
  }

  protected onMessage(data: { scale?: unknown }) {
    if (Array.isArray(data?.scale)) this.scale = data.scale
  }

  // The scale's degrees are absolute (unrooted) pitch classes, laid out as an
  // endless ladder of notes: index k is degree k mod len in octave floor(k / len).
  private note(k: number): number {
    const len = this.scale.length
    return Math.floor(k / len) * 12 + this.scale[mod(k, len)]
  }

  // index of the highest scale note <= v
  private floorIndex(v: number): number {
    const len = this.scale.length
    const octave = Math.floor(v / 12)
    const pc = v - octave * 12
    let i = len - 1
    while (i >= 0 && this.scale[i] > pc) i--
    return octave * len + i // i = -1 falls to the last degree of the octave below
  }

  // Index of the nearest note to v among those whose index is anchor + a
  // multiple of step (step 1: every scale note). Ties go to the lower note.
  private quantizeIndex(v: number, step: number, anchor: number): number {
    const low = this.floorIndex(v)
    const kLow = low - mod(low - anchor, step)
    const kHigh = kLow + step
    return v - this.note(kLow) <= this.note(kHigh) - v ? kLow : kHigh
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean {
    const input = inputs[0]
    const output = outputs[0]
    const offset = parameters.offset[0]
    const skip = parameters.skip[0]
    const step = Number.isFinite(skip) ? Math.max(0, Math.round(skip)) + 1 : 1
    // the skipped pattern starts from the scale note nearest to offset
    const anchor = this.quantizeIndex(offset, 1, 0)

    for (let chn = 0; chn < output.length; chn++) {
      const inChannel = input?.[chn]
      const outChannel = output[chn]
      for (let sample = 0; sample < outChannel.length; sample++) {
        const signal = inChannel?.[sample] ?? 0
        outChannel[sample] = this.note(this.quantizeIndex(signal + offset, step, anchor))
      }
    }

    return this.alive
  }
}

registerProcessor('quantizer-processor', QuantizerProcessor)
