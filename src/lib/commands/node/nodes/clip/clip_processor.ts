import { DisposableProcessor } from "../../processor"

class ClipProcessor extends DisposableProcessor {

	static get parameterDescriptors() {
		return [
			{
				name: 'min',
				defaultValue: 0,
				automationRate: 'k-rate'
			},
			{
				// 0, not 1: the value comes from a connected ConstantSourceNode,
				// which would otherwise be added on top of the default
				name: 'max',
				defaultValue: 0,
				automationRate: 'k-rate'
			}
		]
	}

	process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>) {
		const input = inputs[0]
		const output = outputs[0]

		const min = parameters.min[0]
		const max = parameters.max[0]

		// with no outputChannelCount, the output follows the input's channel
		// count, so mono stays mono and stereo is clipped per channel
		const channels = Math.min(input.length, output.length)
		for (let chn = 0; chn < channels; chn++) {
			const inFrame = input[chn]

			for (let sampleIdx = 0; sampleIdx < inFrame.length; sampleIdx++) {

				const sampleValue = inFrame[sampleIdx]
				output[chn][sampleIdx] = Math.max(min, Math.min(max, sampleValue))
			
			}
		}

		return this.alive
	}
}

registerProcessor('clip-processor', ClipProcessor)