import { DisposableProcessor } from "../../processor"

// T flip-flop: flips between 0 and 1 on each rising edge of the input across
// threshold. The node scales the 0/1 state by gain.
export class ToggleProcessor extends DisposableProcessor {

  private state = 0
  private armed = true

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [inputIn, thresholdIn, resetIn] = inputs
    const output = outputs[0]
    const numSamples = output[0]?.length ?? 0

    const inputChannel = inputIn?.[0]
    const thresholdChannel = thresholdIn?.[0]
    const resetChannel = resetIn?.[0]

    for (let sample = 0; sample < numSamples; sample++) {
      const input = inputChannel?.[sample] ?? 0
      const threshold = thresholdChannel?.[sample] ?? 0
      const reset = resetChannel?.[sample] ?? 0

      // as in samphold: flip once per crossing, re-arm when the input falls
      // back below threshold, so holding a pad down doesn't keep flipping
      if (input > threshold) {
        if (this.armed) {
          this.state = 1 - this.state
          this.armed = false
        }
      } else {
        this.armed = true
      }

      // reset wins: the output stays at 0 for as long as reset is high
      if (reset > 0) this.state = 0

      for (let chn = 0; chn < output.length; chn++) {
        output[chn][sample] = this.state
      }
    }

    return this.alive
  }
}

registerProcessor('toggle-processor', ToggleProcessor)
