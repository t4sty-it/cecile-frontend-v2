import { Node } from "../../node"
import { midiNoteIn } from "./noteIn"
import { midiKeyboardIn } from "./keyboardIn"
import { midiCcIn } from "./ccIn"
import { midiPitchIn } from "./pitchIn"
import { midiAftertouchIn } from "./aftertouchIn"
import { midiPolyAftertouchIn } from "./polyAftertouchIn"
import { midiPcIn } from "./pcIn"
import { midiSysMessageIn } from "./sysMessageIn"
import { midiPolyNoteIn4, midiPolyNoteIn8 } from "./polyNoteIn"
import { midiPadsIn } from "./padsIn"

export const midiNodes: Record<string, Node> = {
  'midi-note-in': midiNoteIn,
  'midi-keyboard-in': midiKeyboardIn,
  'midi-pads-in': midiPadsIn,
  'midi-cc-in': midiCcIn,
  'midi-pitch-in': midiPitchIn,
  'midi-aftertouch-in': midiAftertouchIn,
  'midi-poly-aftertouch-in': midiPolyAftertouchIn,
  'midi-pc-in': midiPcIn,
  'midi-sys-message-in': midiSysMessageIn,
  polynote4: midiPolyNoteIn4,
  polynote8: midiPolyNoteIn8,
}
