# Cécile command language

Cécile lets you build a patch by typing short commands into the console bar
at the bottom of the editor, instead of (or alongside) placing modules and
dragging wires with the mouse. New modules appear at the mouse position.

```cecile
oscillator > filter > gain > out
```

This creates four modules and wires each one into the next. Thanks to fuzzy
matching, the same patch can be written as:

```cecile
osc > f > g > out
```

This page is the reference for the language. For the list of available
modules and what they do, see the [module reference](modules.md). The authoritative
syntax is the grammar in
[`src/lib/lang/grammar.pegjs`](../src/lib/lang/grammar.pegjs), and the
semantics live in [`src/lib/lang/exec.ts`](../src/lib/lang/exec.ts).

## Overview

A command is a sequence of **terms** separated by **connectors**:

```
term [connector term] [connector term] ...
```

- A **term** is either a **creator** (makes new modules) or a **selector**
  (`$...`, refers to modules already in the patch).
- A **connector** (`>`, `<` or `=`) wires the term on its left into the term
  on its right. Signal always flows left to right.
- Any term can be followed by **params** (`@name=value`) to set values on
  the modules it creates.

A command runs in three phases: selectors are resolved first, then new
modules are created, then connections are made. A command that refers to a
module type that does not exist, or to an inlet/outlet that cannot be found,
fails as a whole and shows an error in the console bar.

A command can span several lines, one command per line (see
[Multi-line commands](#multi-line-commands)).

A **definition** (`name := ( ... )`) turns a set of commands into a reusable
group module (see [Groups](#groups)).

Two other command forms exist: **meta commands** (`#name args`) and the
**`?` help suffix**, both described at the end of this page.

## Creating modules

Name a module type to create one:

```cecile
oscillator
```

### Labels

Append `:label` to give the new module a label. Labels can later be used to
select modules (see [Selecting modules](#selecting-modules)):

```cecile
oscillator:vco
```

### Count

Prefix `<count>*` to create several copies at once. All copies share the
same label:

```cecile
3*oscillator:vco
```

creates three oscillators, all labelled `vco`. Whitespace around `*` is
allowed (`3 * oscillator`).

### Naming rules

Module types, labels and param names are identifiers: letters, `_`, and, after
the first character, digits and `-`. So `vco2` is a valid label, but `2vco`
is not.

## Selecting modules

Prefix a term with `$` to refer to modules that already exist in the patch
instead of creating new ones:

```cecile
oscillator > $gain
```

creates a new oscillator and connects it to every existing gain module.

A selector can match by type, by label, or by both:

```
$gain            # every gain module
$:mixer          # every module labelled "mixer", whatever its type
$oscillator:vco  # every oscillator labelled "vco"
```

```cecile
$oscillator:vco > $gain:mixer
```

connects every oscillator labelled `vco` to every gain labelled `mixer`,
without creating anything.

Notes:

- Both the type and the label are fuzzy-matched (see
  [Fuzzy matching](#fuzzy-matching-and-abbreviations)), so `$:mix` also
  selects modules labelled `mixer`.
- A selector only sees the modules on screen: inside a group it sees that
  group's modules, and at the top level it sees groups but not what's in
  them (see [Groups](#groups)).
- A selector that matches nothing is not an error; it simply produces no
  connections.
- Params written after a selector (`$osc @frequency=220`) are accepted by the
  parser but currently ignored: params are only applied to newly created
  modules.

## Connecting modules

There are three connectors. In all cases the left term is the source and the
right term is the destination.

| Connector | Behaviour |
|-----------|-----------|
| `>`       | Connect every source module to every destination module. |
| `<`       | Same as `>` in the current implementation. |
| `=`       | Connect modules pairwise: 1st to 1st, 2nd to 2nd, and so on. Extra modules on the longer side are left unconnected. |

> `>` and `<` are parsed as distinct operators (many-to-one and one-to-many),
> but both currently connect all sources to all destinations, and neither
> reverses the direction of the signal.

Connect three oscillators to a single gain:

```cecile
3*oscillator > gain
```

Connect each of three oscillators to both of two filters (six wires):

```cecile
3*oscillator > 2*filter
```

Connect the first two oscillators to one gain each, leaving the third
unconnected:

```cecile
3*oscillator = 2*gain
```

### Choosing inlets and outlets

By default a connection goes from the source's outlet named `output` to the
destination's inlet named `input`. To use a different one, name it next to
the connector:

```
<source> [}outlet] <connector> [inlet{] <destination>
```

- `}name`, written **before** the connector, picks an outlet on the source.
- `name{`, written **after** the connector, picks an inlet on the
  destination.
- Either one can be omitted, and spaces around the braces are optional.

Modulate an existing oscillator's frequency with a new, slow oscillator:

```cecile
oscillator:lfo @frequency=2 > frequency{ $oscillator:vco
```
this wires the output of the lfo to the frequency of the vco.

Trigger a sample-and-hold from a clock:

```cecile
clock > trigger{ samphold
```

Use both: route a MIDI keyboard's `velocity` outlet into the `gain` inlet of
the gain labelled `amp`:

```cecile
midi-keyboard-in }velocity > gain{ $gain:amp
```

Inlet and outlet names are fuzzy-matched too (`freq{` finds `frequency`).
If a name matches several inlets/outlets, all of them are connected. If it
matches none, the command fails with an error such as
`No input named "xyz" found`.

Only real signal inlets/outlets can be wired. Settings that are not signal
inputs (for example a MIDI module's device or CC number) can never be the
target of a connection; set them with params instead.

Some modules have no outlet called `output` (MIDI input modules expose
`frequency`, `velocity`, `value` and so on). Connecting from them without an
explicit `}outlet` produces no wire, so name the outlet:

```cecile
midi-keyboard-in }frequency > frequency{ oscillator
```

### Chaining

Connectors can be chained. Each connector links the two terms immediately
around it, so a term in the middle is the destination of the previous
connection and the source of the next one:

```cecile
oscillator > filter > gain > out
```

Every creator in a chain creates new modules. To route into a module that
already exists (for example an `out` you created earlier), use a selector:

```cecile
4*oscillator @frequency=110*2^z > gain:mix > $out
```

## Multi-line commands

Press <kbd>Shift</kbd>+<kbd>Enter</kbd> in the console to start a new line.
Each line is a command of its own, and the lines run in order, exactly as if
you had typed them one at a time. In particular, a selector sees the modules
created by the lines above it, so you can build a patch step by step:

```cecile
noise > g:range @gain=12 > sh
clock @bpm=240 > trigger{ $sh
$sh > q @scale=pentatonic > frequency{ osc > g:vca @gain=0.2 > out
```

Here `$sh` on the second and third lines refers to the sample & hold created
on the first one. A selector never sees modules created by lines *below* it.

A few more rules:

- Blank lines are ignored.
- A single command can't be split across lines: `osc >` followed by `gain` on
  the next line is a syntax error.
- The whole block succeeds or fails together. If any line fails, nothing is
  added to the patch, and the error tells you what went wrong.
- Each line places its new modules below those of the previous line, so the
  patch doesn't pile up under the mouse.
- <kbd>↑</kbd> and <kbd>↓</kbd> move between lines; they only browse the
  command history from the first or last line. A multi-line command is
  stored in the history as a single entry.

## Params

Follow a term with `@name=value` to set a param on the modules it creates.
Several params can be chained, with or without spaces:

```cecile
oscillator@frequency=220
3*oscillator:supersaw @shape=saw @frequency=220+10*r
```

Param names are fuzzy-matched against the module's params, so
`@freq=220` (or even `@f=220` on an oscillator) sets `frequency`.

### Expressions

Numeric values can be arithmetic expressions:

| Syntax  | Meaning |
|---------|---------|
| `+ -`   | addition, subtraction |
| `* /`   | multiplication, division |
| `^`     | power (`2^3` is 8) |
| `( )`   | grouping |

Numbers can be integers (`440`) or decimals (`0.5`, `.5`). A negative
decimal can be written directly (`-0.5`), but a negative integer cannot:
write `-3.0` or `0-3` instead of `-3`.

```cecile
oscillator @frequency=(220+20)*2^2
```

### Variables

Expressions can use three variables:

- `n`: the position of the module within the batch being created, starting
  at 1.

  ```cecile
  3*oscillator @frequency=220*n
  ```

  gives three oscillators at 220, 440 and 660 Hz.

- `z`: the same position, starting at 0.

  ```cecile
  3*oscillator @frequency=110*2^z
  ```

  gives three oscillators at 110, 220 and 440 Hz (octaves).

- `r`: a random number in the range [0, 1), drawn separately for every
  module and every param.

  ```cecile
  3*oscillator @frequency=220+10*r
  ```

  gives three slightly detuned oscillators between 220 and 230 Hz.

### Symbol values

Params that take a choice or a string (such as an oscillator's `shape` or a
filter's `shape`) accept a bare word. For choice params the word is
fuzzy-matched against the available options, so it can be abbreviated:

```
oscillator @shape=saw          # sawtooth
filter @shape=high             # highpass
```

### Units

A number can be followed, with no space in between, by a unit: `ms`, `s`,
`hz`, `bpm` or `%` (upper or lower case). Notes are values too, written as a
letter, an optional `#` or `b`, and an octave, which can't be left out:
`C4`, `Db7`, `F#2`, `C-1`.

```cecile
delay @time=40ms
quantizer @offset=C4
clock @bpm=500ms
```

Each value is converted on the spot into the unit its param works in, and the
rest of the expression is plain arithmetic on numbers. The quantizer's
`offset` is in notes, so `@offset=C4+7` is a G4, while on an oscillator
`@frequency=C4+7` is C4's frequency plus 7 Hz. A unit can also follow
parentheses:

```cecile
3*oscillator @frequency=(n*100)hz
```

Times, frequencies, tempos and notes all convert into each other: a period
is one over a frequency, so `clock @bpm=1s` is 60 bpm and even
`delay @time=A4` sets a delay of one period of a 440 Hz wave (about 2.3 ms).

`%` is always a hundredth (`@mix=30%` is 0.3). A param that doesn't declare
a unit takes the number as written: `40ms` is 40, and a note is its MIDI
number (`C4` is 60).

Units only apply to the values you set: a signal patched into a param is
used as it is. A param's field on the canvas accepts the same values, in
any unit: typing `C4` into an oscillator's `frequency` works, and the field
keeps showing `C4` rather than the frequency it stands for. A value that
differs on each module of a batch (`3*oscillator @frequency=(n*100)hz`)
shows each module's own number instead.

## Groups

A group is a module that contains other modules. On the canvas it shows up as
a single box. Double-click it to go inside, and use the breadcrumb at the top
of the editor to go back up. Groups can also be made with the mouse, by
selecting modules and pressing <kbd>g</kbd> (see the
[shortcuts](shortcuts.md)). This section covers how to define and create them
from the console.

### Defining a group

`name := ( commands )` defines a group called `name`:

```cecile
supersaw := ( inlet:frequency > frequency{ 3*osc @shape=saw @freq=220+10*r > outlet )
supersaw > out
```

The first line only stores the definition; nothing is added to the patch.
The second line creates a `supersaw` group and wires it to a new `out`. A
group is created exactly like any other module, so a count, a label and
connectors all work:

```cecile
2*supersaw:pad > $out
```

Every copy is built from scratch by running the commands of the definition
again. The two `pad` groups above are independent, and each one draws its own
random detuning from `r`.

A definition can span several lines inside the parentheses. The opening `(`
must be on the same line as `:=`:

```cecile
voice := (
  inlet:pitch > frequency{ osc:vco @shape=saw > f:vcf > g:vca > outlet
  inlet:cutoff > frequency{ $f:vcf
)
voice
```

### Inlets and outlets

A group gets its inlets and outlets from the `inlet` and `outlet` modules
inside it, in the style of Pure Data:

- an `inlet` passes whatever is connected to the group's matching inlet on to
  the modules it is wired to;
- an `outlet` sends what it receives out of the matching outlet of the group.

The label of an `inlet`/`outlet` becomes the name of the group's
inlet/outlet. In the `voice` example above, the group has inlets called
`pitch` and `cutoff`, so you can pick them with `name{` like any other inlet:

```cecile
midi-keyboard-in }frequency > pitch{ voice > out
```

Unlabelled inlets are named `input`, `i1`, `i2`, ..., and unlabelled outlets
`output`, `o1`, `o2`, ..., from top to bottom. A group with a single unlabelled
inlet and outlet can therefore be connected without naming them, as in
`osc > mygroup > out`.

### Arguments

A definition can take arguments, named between parens after its name. They
stand for values or for whole modules, given when the group is created:

```cecile
voice(freq, cutoff) := ( osc @shape=saw @frequency=freq > filter @frequency=cutoff > outlet )
voice(220, 800) > out
```

Here an argument is a module, which the definition creates four times:

```cecile
harmonics(child) := ( 4*child @frequency=n*110 > gain @gain=0.2 > outlet )
harmonics(osc @shape=saw) > out
```

The parens must follow the name with no space in between. An argument can be:

- a **value**, for a param (`@frequency=freq`), in an expression
  (`@frequency=freq*2`) or as a count (`count*child`). Notes and units work as
  usual: `voice(A3, 2000hz)`. Put spaces around a minus (`freq - 10`), as
  `freq-10` is a name;
- an **option** of a param, such as `saw`;
- a **module** or a **definition**, with its own params and arguments:
  `harmonics(osc @shape=saw)`, `harmonics(voice(220, 800))`. A group made with
  the mouse has no definition, so it can't be given.

**Params.** The params given with a module are defaults: the ones the
definition sets win. `harmonics(osc @shape=saw @frequency=50)` still plays 110,
220, 330 and 440 Hz. Their `n`, `z` and `r` are evaluated for every copy.

**By name.** `@name=value` after a definition sets the argument with that name,
so `voice(220, 800)` is the same as `voice @freq=220 @cutoff=800`. This lets
`harmonics` take definitions as well as modules, as long as they have a
`frequency` argument. Arguments can also be given in part, leaving the rest to
the definition that receives them:

```cecile
harmonics(child) := ( 4*child @frequency=n*110 > gain @gain=0.2 > outlet )
pluck(frequency, cutoff) := ( osc @shape=saw @frequency=frequency > filter @frequency=cutoff > outlet )
harmonics(pluck @cutoff=800) > out
```

**Selecting.** Inside the definition, `$child` selects the modules created from
the argument `child`, whatever they are. Selecting them by type doesn't work:
`$osc` only finds the oscillators the definition itself creates.

```cecile
vibrato(child) := (
  child > outlet
  osc @frequency=5 > gain @gain=10 > frequency{ $child
)
vibrato(osc @shape=saw) > out
```

Arguments are always written in full, never abbreviated, and can't be called
`n`, `z`, `r` or like a note (`a1`). They're set once, when the group is
created: to change something while it plays, use an inlet.

### Scope

- A definition made at the top of a command is **global**. It stays
  available to every later command, and you can create the group as many
  times as you like, at the top level or inside other groups.
- A definition made inside another definition is **local**. It can only be
  used within that definition:

  ```cecile
  stack := (
    voice := ( osc @shape=saw @freq=110*2^r > outlet )
    3*voice > g @gain=0.3 > outlet
  )
  stack > out
  ```

  `stack` contains three `voice` groups, but typing `voice` afterwards fails,
  because `voice` only exists inside `stack`.
- Defining a name again replaces the old definition for later commands.
  Groups that already exist are left as they are.
- A definition can use a group defined after it, as long as that group exists
  by the time the first one is created.
- A definition sees the names around the place it's written in: its arguments,
  its local definitions, those of the definitions it's inside of, then the
  global ones. It never sees the local names of a definition that uses it.
  Likewise, an argument means what it means where the group is created, even if
  the definition has something else by that name.

### Rules and limitations

- The commands of a definition run on their own: selectors inside it only see
  the modules created by the definition itself.
- Selectors outside a group never see inside it. After `supersaw`, the line
  `$osc > gain` does not reach the oscillators in the group, but
  `$supersaw > gain` connects the group itself.
- A group has no params of its own: `@name=value` sets an
  [argument](#arguments), and is an error if the definition has none by that
  name.
- A definition can't use itself, directly or through another group:
  `loop := ( loop )` fails as soon as `loop` is created.
- Group names follow the [naming rules](#naming-rules), so they can't start
  with a digit.
- A definition with the same name as a module type takes precedence over that
  module type. Fuzzy matching also searches definitions first.
- Meta commands, `?` and blank-only bodies are not allowed inside a
  definition.
- Definitions belong to the patch: saving it (<kbd>s</kbd>) saves them too, and
  loading a patch replaces them. Unsaved, they last until the page is reloaded.

## Fuzzy matching and abbreviations

Module types, selector types and labels, param names, and inlet/outlet names
are all fuzzy-matched, so you rarely need to type full names. A short name
is resolved by trying, in order of preference:

1. an exact match (`out` is `out`, not `oscillator`);
2. a name starting with what you typed (`osc` matches `oscillator`);
3. a name containing your letters in order (`ctt` matches `constant`).

When several names qualify, the first one according to that order (and
then the order modules are registered in) wins. For example, `f` creates a
`filter` and `g` creates a `gain`:

```cecile
osc > f > g > out
```

Selectors use the same matching but keep **every** match, so a very short
selector such as `$:a` may select more modules than intended. Similarly, a
very short param name applies to every param of the module it matches, and a
short inlet/outlet name connects every inlet/outlet it matches. When in
doubt, type a few more letters.

## Meta commands

A command starting with `#` is a meta command: it runs an editor action
instead of changing the patch. Arguments are separated by spaces:

```
#name arg1 arg2
```

The meta commands are:

| Command        | Effect |
|----------------|--------|
| `#import <package>[@<version>] [as <alias>]` | Adds a module published by someone else to the patch, see [Importing modules](#importing-modules). |
| `#log args...` | Prints its arguments to the browser's developer console. |

Meta commands can be mixed with other lines in a
[multi-line command](#multi-line-commands). An unknown meta command prints
`command not found` to the developer console and leaves the patch unchanged.

### Importing modules

Modules don't all ship with Cécile: anyone can publish one on npm (see
[Publishing a module](publishing.md)), and the **Libraries** page (menu, or
<kbd>l</kbd>) lists them. `#import` adds one to the patch under a short name,
its **alias**, which you then use like any module name:

```
#import @alice/wavefolder as wf
osc > wf > out
```

- The package is written exactly as on npm, scoped (`@alice/wavefolder`) or
  not (`wavefolder`).
- Without `as`, the alias is the last part of the package name
  (`wavefolder`). It must be a valid module name: letters, digits, `_` and
  `-`, not starting with a digit.
- `@<version>` picks an exact version (`@alice/wavefolder@1.2.0`) or a tag
  (`@latest`). Without it, the latest version is used, and **pinned**: the
  patch remembers the exact version, and so does every later `#import` of the
  same package under the same alias.
- A module you're writing can be imported from your machine by URL, with an
  alias: `#import http://localhost:5174 as wf`. Importing it again reloads its
  code, see [Trying it locally](publishing.md#trying-it-locally).
- Imports are **hoisted**: every `#import` of a multi-line command is fetched
  before the command runs, so a module can be used on any line of it. If a
  module can't be fetched, the command applies nothing.
- An alias never hides anything: importing under the name of a built-in
  module, of a [group definition](#groups) or of another package is an error,
  and so is defining a group named like an imported module.
- Selectors match imported modules by alias, like any other: `$wf`.

There are two kinds of modules:

- **Abstractions** are groups built from existing modules, like the ones you
  [define](#defining-a-group) yourself; an imported abstraction becomes a group
  definition. They're data, not code.
- **Worklets** run their own audio processing code. It runs in the browser's
  audio thread, which can't reach your patches or the network, but nobody
  reviews it: a broken one can stop the audio or crash the tab. Cécile names
  the culprit when that happens and offers to **block** it; blocked modules can
  be re-enabled from the Libraries page.

The patch records each imported module with a hash of its code, so loading the
patch later fetches exactly the same code (cached after the first time, so it
also works offline). A module that can't be loaded, or that is blocked, becomes
a silent **placeholder** that keeps its params and wires, so nothing in the
patch is lost.

To remove a module from the patch, open the Libraries page and press
**Remove** next to it under "In this patch". Its nodes stay where they are:
a worklet's nodes become placeholders, marked "module removed", and an
abstraction's groups keep working (only its definition goes, so new ones can't
be created). Undo brings the module back. Until those placeholders are deleted,
their alias can't be used to import a different module, which might not have
the same params.

## Help (`?`)

Ending any command with `?` marks it as a help request:

```
oscillator > gain ?
```

The parser recognises this, but help is **not implemented yet**: a command
ending in `?` currently does nothing to the patch and reports an error.
