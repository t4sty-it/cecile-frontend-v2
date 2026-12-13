import { Node } from "../node"

import { oscillator } from "./oscillator"
import { out } from "./out"
import { gain } from "./gain"
import { constant } from "./constant"
import { filter } from "./filter"
import { noise } from "./noise"
import { ahr } from "./ahr"
import { adsr } from "./adsr"
import { clip } from "./clip"
import { delay } from "./delay"
import { panner } from "./panner"
import { merge } from "./merge"
import { widener } from "./widener"
import { display } from "./display"
import { midiNodes } from "./midi"
import { clock } from "./clock"
import { samphold } from "./samphold"
import { toggle } from "./toggle"
import { quantizer } from "./quantizer"
import { mtof } from "./mtof"
import { sample } from "./sample"
import { input } from "./input"
import { reverb } from "./reverb"
import { chorus } from "./chorus"
import { waveshaper } from "./waveshaper"
import { inlet, outlet } from "./ports"

export const nodes: Record<string, Node> = {
  oscillator,
  gain,
  out,
  constant,
  filter,
  noise,
  ahr,
  adsr,
  clip,
  delay,
  panner,
  merge,
  widener,
  display,
  clock,
  samphold,
  toggle,
  quantizer,
  mtof,
  sample,
  inlet,
  outlet,
  input,
  reverb,
  chorus,
  waveshaper,
  ...midiNodes
}