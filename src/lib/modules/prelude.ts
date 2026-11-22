import { WorkletManifest } from "./manifest"

// A third-party processor runs from a blob: the source we hashed, prefixed
// with a one-line prelude that shadows `registerProcessor` for that module:
// - names are prefixed with the module's `package@version`, so modules (and
//   versions of one module) can't clash in the shared AudioWorkletGlobalScope
// - parameterDescriptors come from the manifest, with defaultValue 0: the
//   value is fed by a ConstantSourceNode and would otherwise be added twice
// - `{dispose: true}` (see CustomAudioNode.dispose) stops the processor, so
//   contributors don't need a base class
// - string params arrive through `onParam(name, value)`, if the class has one
// It's one line so error line numbers in the module stay as written.
export function prelude(key: string, manifest: WorkletManifest): string {
  const descriptors = manifest.params
    .filter(p => p.dataType == 'number')
    .map(p => ({ name: p.name, defaultValue: 0, automationRate: 'a-rate' }))

  return `const registerProcessor = ((register, prefix, descriptors) => (name, C) => register(prefix + name, class extends C {` +
    ` static get parameterDescriptors() { return descriptors }` +
    ` constructor(options) { super(options); this.__cecileAlive = true;` +
    ` this.port.addEventListener('message', e => { const d = e.data;` +
    ` if (d && d.dispose) this.__cecileAlive = false;` +
    ` else if (d && typeof d.cecileParam == 'string' && typeof this.onParam == 'function') this.onParam(d.cecileParam, d.value) });` +
    ` this.port.start() }` +
    ` process(inputs, outputs, parameters) { return this.__cecileAlive ? super.process(inputs, outputs, parameters) : false }` +
    ` }))(globalThis.registerProcessor, ${JSON.stringify(key + ':')}, ${JSON.stringify(descriptors)});`
}

export const processorName = (key: string, manifest: WorkletManifest) => `${key}:${manifest.processor}`
