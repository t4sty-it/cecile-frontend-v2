import { ModuleRef } from "@/lib/modules/registry"
import { isLocal } from "@/lib/modules/spec"
import { Patch } from "."

// What loading a patch someone else made will do beyond drawing nodes: the
// code it downloads and the devices it opens. Shown before a shared patch
// loads, so the user can say no.
export type PatchDescription = {
  modules: { alias: string, ref: ModuleRef, local: boolean }[],
  // an `input` node: asks for the microphone (or another audio input)
  recordsAudio: boolean,
  // an `out` node: makes sound
  playsAudio: boolean,
  // a midi node: asks for the MIDI devices
  readsMidi: boolean,
}

// the names in nodes/midi, which can't be imported here: they build on Web
// Audio classes that don't exist outside the browser (or in tests)
const MIDI = /^(midi-.+|polynote\d+)$/

// Only the nodes the patch instantiates (at any group depth) count: a
// definition nobody uses opens nothing
export function describePatch({ nodes, modules }: Patch): PatchDescription {
  const names = new Set(nodes.map(n => n.name))
  return {
    modules: Object.entries(modules).map(([alias, ref]) => ({ alias, ref, local: isLocal(ref.package) })),
    recordsAudio: names.has('input'),
    playsAudio: names.has('out'),
    readsMidi: [...names].some(name => MIDI.test(name)),
  }
}
