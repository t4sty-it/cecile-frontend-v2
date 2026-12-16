# Modules

These are all the modules you can create in Cécile. Every name can be abbreviated when you
type it in the console (`osc` for `oscillator`, `sh` for `samphold`, …). See the
[language reference](language.md) for how to create and connect them.

Unless noted otherwise, a module reads its signal from an inlet called `input` and sends it
out of an outlet called `output`. Those are the ones a connector uses by default.

## Sources

| Module | Description |
|--------|-------------|
| `oscillator` | Periodic waveform (`sine`, `triangle`, `square`, `sawtooth`) with modulatable `frequency` and output `gain`. |
| `noise` | White noise. |
| `constant` | Outputs a constant `value`. Useful as a control signal. |
| `clock` | Pulse train at a given `bpm` and `pulseWidth`. |
| `sample` | Plays an audio `file` (mixed down to mono). `speed` is the playback rate: 1 plays it at its original pitch, negative values play it backwards, and the default 0 holds it still. `position` (0–1) jumps to that point in the file whenever it changes, and a rising edge of `restart` starts over from the beginning. With `shots` at 0 (the default) it loops forever; with `shots` at n it waits for a `restart`, plays the file n times, then stays silent until the next one. The file isn't saved with the patch. |
| `input` | Audio from a microphone or sound card input. Pick it in `device` (leave it empty for the system default) and set its level with `gain`. The browser asks for microphone access the first time; device names show up once it's granted. |

## Processing

| Module | Description |
|--------|-------------|
| `filter` | Biquad filter (`lowpass`, `highpass`, `bandpass`, `lowshelf`, `highshelf`, `peaking`, `notch`, `allpass`) with `frequency`, `q`, `gain` and `detune`. |
| `gain` | Amplifier / VCA. Its `gain` can be modulated by a signal. |
| `delay` | Delay line with modulatable `time`. |
| `ahr` | Slew / envelope follower. Rises towards the input at the `attack` rate, falls at the `release` rate, and stays within 0–1. Feed it a gate to get an envelope. |
| `adsr` | Envelope generator driven by a gate on `input` (on while > 0). The gate's value (clamped to 0–1) scales the envelope: it peaks at it and sustains at `sustain` times it, so a `velocity` can be the gate. `attack`, `decay` and `release` are times in seconds, `sustain` is a level (0–1); all four can be modulated by a signal. Retriggering starts the attack from the current level. |
| `clip` | Clamps the signal between `min` and `max`. |
| `samphold` | Sample & hold. Captures the input on each rising edge of `trigger` that crosses `threshold`. |
| `toggle` | Flip-flop: each rising edge of `input` that crosses `threshold` flips the output between 0 and `gain` (default 1). The output starts at 0, and `threshold` defaults to 0. Holding the input high doesn't flip it again. While `reset` is above 0 the output stays at 0. Turns a momentary pad into an on/off switch. |
| `quantizer` | Snaps a signal (in semitones) to the nearest note of a `scale` (`major`, `minor harmonic`, `pentatonic`, `chromatic`, or `whole-half`, the diminished scale alternating whole and half steps), after adding `offset`. The main `output` is the note's frequency in Hz (as if through `mtof`), while the `note` outlet gives the note itself. `skip` (an integer, default 0) keeps only every (`skip`+1)th note of the scale, counted from the note nearest to `offset`: with `offset` C4 and the major scale, `skip` 1 gives C4 E4 G4 B4 D5…, `skip` 2 gives C4 F4 B4 E5…. `offset` and `skip` can be modulated: a signal wired into them is added to their value. |
| `mtof` | Converts MIDI note numbers to frequency in Hz. |

Start and stop a clock with a pad. The `samphold` makes the switch happen on a clock tick, so
the clock always restarts with a whole pulse:

```cecile
quantizedToggle := (
  inlet > toggle > samphold:sh
  inlet:clock > trigger { $:sh
  $:sh > g { gain@g=0 > outlet
  $:clock > $gain
)

quantizedToggle:qtog
midi-cc-in } value > $:qtog
clock > $:qtog
```

## Effects

| Module | Description |
|--------|-------------|
| `waveshaper` | Distortion. Multiplies the signal by `drive` (modulatable, up to 16), then bends it through a `shape`: `soft` (tanh saturation), `hard` (clips at ±1), `cubic` (a gentler, rounder clip), `fold` and `sine` (fold back each time they reach ±1, so more drive adds harmonics instead of only getting louder), or `rectify` (absolute value, which sounds an octave up and adds a DC offset). `oversample` (`none`, `2x`, `4x`) reduces aliasing but costs more CPU. Stereo stays stereo. |
| `chorus` | Plays the signal through a delay whose time is swept by a slow LFO. The left and right sweeps are 90° apart. `rate` is the LFO speed in Hz, `delay` the center delay in ms, and `depth` how far the delay swings, in ms. `feedback` (-0.95 to 0.95) turns it into a flanger at short delays. `mix` blends from dry (0) to wet (1). A stereo input is processed per side. |
| `reverb` | Freeverb (by Jezar at Dreampoint). `size` sets how long the tail lasts, `damping` how fast its highs fade, `width` how stereo the tail is (0 is mono), and `mix` blends from dry (0) to wet (1). All four are 0–1 and can be modulated. A stereo input keeps its dry signal on each side. |

`chorus` and `reverb` always output stereo, even from a mono input.

Fold a sine, then add a chorus and some reverb:

```cecile
osc @frequency=110 > waveshaper @shape=fold @drive=3 > chorus > reverb @size=0.8 > out
```

## Stereo

A wire can carry a stereo signal, not only a mono one. Most modules pass whatever arrives
straight through, so a stereo signal stays stereo through `gain`, `filter`, `delay`, `clip` and
into `out`. When several wires go into the same inlet they are added together. A mono signal
plugged into `out` plays on both speakers.

There are two exceptions:

- A stereo signal plugged into a param, such as `gain`, `frequency` or `pan`, is mixed down to
  mono, `(left + right) / 2`.
- `ahr` and `adsr` only use the left channel.

| Module | Description |
|--------|-------------|
| `panner` | Places a signal in the stereo field. `pan` goes from -1 (left) through 0 (center) to 1 (right) and can be modulated by a signal. A mono input is panned at constant loudness. A stereo input has its balance shifted instead. `output` is the stereo result. `left` and `right` are its two channels as separate mono signals. |
| `merge` | Joins two mono signals, on its `left` and `right` inlets, into one stereo `output`. A stereo signal plugged into either inlet is mixed down to mono first. It has no `input` inlet, so name the one you want when you connect to it. |
| `widener` | Turns a mono signal into a wide stereo one by playing it slightly differently on each side, set by `amount` (0–1, modulatable) and `mode`. A stereo input is mixed down to mono first. |

### Widener modes

| Mode | What it does | Summed to mono |
|------|--------------|----------------|
| `phase` (default) | Shifts the phase of the right channel against the left, by up to 90° at `amount` 1, across the whole audible range. The sound gets wider and more diffuse, without an echo. | Keeps its tone. Only the overall level changes, by up to 3 dB. |
| `haas` | Delays the right channel by up to 30 ms. Under 1 ms the sound moves towards the left, the side that arrives first. Higher up it gets wide and roomy but still leans left. | Sounds hollow and metallic, because the delay cancels some frequencies (comb filtering). |
| `comb` | Adds a copy delayed by 15 ms to the left channel and subtracts it from the right, so each side gets the frequencies the other one lacks. `amount` sets how loud the copy is. | The copy cancels out exactly, leaving the original signal (up to 6 dB quieter). |

"Summed to mono" is what happens on a phone speaker or a mono PA, where left and right are
added together. Check a wide patch that way before relying on it.

Slowly sweep a sound from side to side:

```cecile
osc > panner > out
osc:lfo @frequency=0.2 > pan{ $panner
```

Process each side separately, then join them again:

```cecile
noise > panner
$panner }left > filter @frequency=500 > left{ merge > out
$panner }right > filter @frequency=5000 > right{ $merge
```

Widen a sawtooth:

```cecile
osc @shape=sawtooth @frequency=110 > widener @mode=phase @amount=1 > out
```

You can build the same effects by hand with `delay`, an all-pass `filter`, or a `gain` of -1,
then join the two sides with `merge`.

## Outputs

| Module | Description |
|--------|-------------|
| `out` | Sends the signal to your speakers. |
| `display` | Logs its input value to the browser console under a `label`. Handy for debugging control signals. |

## MIDI input

All MIDI modules have a `device` and a `channel` param. Leave either empty to accept any device
or channel. Apart from `midi-cc-in`, MIDI modules have no outlet called `output`, so name the
one you want when you connect them, e.g. `midi-keyboard-in }frequency > frequency{ osc`.

The easiest way to create one is [MIDI learn](../README.md#midi-learn): press <kbd>m</kbd> and
move a control on your device.

| Module | Outputs |
|--------|---------|
| `midi-note-in` | `frequency` and `velocity` of the last note received. |
| `midi-keyboard-in` | Like `midi-note-in`, but keeps track of held notes (last-note priority) and applies pitch bend (`pitchRange` in semitones). |
| `midi-pads-in` | Four pads: `velocity1`…`velocity4` follow the velocity of the notes set in `note1`…`note4` (36–39 by default, where pad controllers and General MIDI drums usually start), and drop to 0 when the note is released. |
| `midi-cc-in` | `value` of a control change (0–127, filter by `cc` number), and the default `output`: the same value normalized to 0–1. |
| `midi-pitch-in` | Pitch-bend `pitch`. |
| `midi-aftertouch-in` | Channel aftertouch `pressure`. |
| `midi-poly-aftertouch-in` | Polyphonic aftertouch `note` and `pressure`. |
| `midi-pc-in` | Program change `program`. |
| `midi-sys-message-in` | Status byte of system messages. |
| `polynote4`, `polynote8` | Polyphonic notes: spreads held notes over 4 or 8 voices, each with its own `frequencyN` and `velocityN` (a free voice first, otherwise the oldest note is stolen). Applies pitch bend (`pitchRange` in semitones) to every voice. |

To play a voice polyphonically, define it as a [group](language.md#groups) and wire one copy
per voice with `=`, which pairs `frequency1…4` with the four groups' `frequency` inlets in order:

```cecile
voice := ( inlet:frequency > frequency{ osc > outlet )
polynote4 }frequency = frequency{ 4*voice > out
```

Wire `velocity` the same way (e.g. into an `ahr` driving a `gain` inside the voice) to hear notes
start and stop.
