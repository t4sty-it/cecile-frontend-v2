// The AudioWorkletProcessor: a thin per-sample loop around the module's logic,
// which lives in its own pure file (e.g. ./{{module}}.ts) so it can be tested
// without an audio thread.
//
// Inputs and outputs are the manifest's signal inlets and outlets, in order.
// Number params arrive in `parameters` at audio rate (knob + patched signal):
// don't declare parameterDescriptors, Cécile does it from the manifest.
// String params arrive through onParam.

class ModuleProcessor extends AudioWorkletProcessor {
  private mode = ''

  onParam(name: string, value: string) {
    if (name == 'mode') this.mode = value
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean {
    // a disconnected input is an empty array
    const input = inputs[0]?.[0]
    const [out] = outputs
    const { amount } = parameters
    const length = out?.[0]?.length ?? 128

    for (let i = 0; i < length; i++) {
      const x = input?.[i] ?? 0
      const a = amount.length > 1 ? amount[i] : amount[0]
      // no allocation in here: it runs 44100+ times a second
      write(out, i, x * a)
    }

    // Cécile stops the processor when the node is deleted
    return true
  }
}

function write(output: Float32Array[] | undefined, i: number, value: number) {
  if (!output) return
  for (let ch = 0; ch < output.length; ch++) output[ch][i] = value
}

// the same name as `processor` in the manifest
registerProcessor('my-module', ModuleProcessor)
