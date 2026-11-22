import { ParamData } from "@/data/Param"
import { AudioValue, CustomAudioNode } from "@/lib/commands/node/custom"
import { WorkletManifest } from "./manifest"

const ofKind = (params: ParamData[], type: ParamData['type'], dataType: ParamData['dataType']) =>
  params.filter(p => p.type == type && p.dataType == dataType)

// The host side of every worklet module: signal inlets/outlets become the
// processor's inputs/outputs in manifest order, numbers become its
// AudioParams, strings become messages.
export class WorkletModuleNode extends CustomAudioNode {

  constructor(
    actx: AudioContext,
    module: { name: string, url: string, manifest: WorkletManifest },
    // the processor failed to load or threw in process(): it's silent from now on
    onError: (message: string) => void,
  ) {
    super(actx)

    const { params } = module.manifest
    const inputs = ofKind(params, 'input', 'signal')
    const outputs = ofKind(params, 'output', 'signal')
    const numbers = params.filter(p => p.dataType == 'number')
    const strings = params.filter(p => p.dataType == 'string')

    const inNodes = inputs.map(() => this.own(new GainNode(actx)))
    const outNodes = outputs.map(() => this.own(new GainNode(actx)))
    const sources = numbers.map(() => {
      const src = this.own(actx.createConstantSource())
      src.offset.value = 0
      src.start()
      return src
    })

    // string values set before the worklet is ready are sent once it is
    const strValues = new Map<string, string>()
    let worklet: AudioWorkletNode | undefined
    const send = (name: string, value: string) => worklet?.port.postMessage({ cecileParam: name, value })

    this.createWorklet(module.name, module.url, {
      numberOfInputs: inputs.length,
      numberOfOutputs: outputs.length,
    })
    .then(n => {
      n.onprocessorerror = () => onError('threw an error while processing audio (details in the browser console)')
      inNodes.forEach((g, i) => g.connect(n, 0, i))
      outNodes.forEach((g, i) => n.connect(g, i, 0))
      sources.forEach((src, i) => src.connect(n.parameters.get(numbers[i].name)!))
      worklet = n
      strValues.forEach((value, name) => send(name, value))
    })
    .catch(e => onError(`couldn't be loaded: ${e instanceof Error ? e.message : e}`))

    const stringValue = (name: string): AudioValue => ({
      get value() { return strValues.get(name) ?? '' },
      set value(v: string) {
        strValues.set(name, v)
        send(name, v)
      },
    })

    this.params = Object.fromEntries([
      ...inputs.map((p, i) => [p.name, inNodes[i]]),
      ...outputs.map((p, i) => [p.name, outNodes[i]]),
      ...numbers.map((p, i) => [p.name, sources[i].offset]),
      ...strings.map(p => [p.name, stringValue(p.name)]),
    ])
  }
}
