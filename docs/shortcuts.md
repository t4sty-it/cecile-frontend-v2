# Shortcuts

Keyboard shortcuts work anywhere on the canvas. While the console is focused, typing goes to
the console instead, so the editor shortcuts below don't fire (there, <kbd>Ctrl</kbd> + <kbd>z</kbd>
undoes your typing, not the patch).

The command palette, save, load, MIDI learn and the Libraries page are also in the menu at the top right of the
editor, which lists their keys.

## Editor

| Key | Action |
|-----|--------|
| <kbd>Space</kbd> | Focus the console input. |
| <kbd>p</kbd> | Open the command palette, to place a module from a list. |
| <kbd>n</kbd> | Start a new, empty patch; asks first if the current one isn't empty. Clears the undo history, so it can't be undone. |
| <kbd>s</kbd> | Save the patch in this browser, or export it as a `.json` file. Audio files picked in `sample` modules aren't saved. |
| <kbd>o</kbd> | Load a patch saved in this browser, or import a `.json` file. Loading clears the undo history, so it can't be undone. |
| <kbd>l</kbd> | Open the Libraries page: browse the modules published by others, see what the patch [imports](language.md#importing-modules), re-enable blocked modules. |
| <kbd>m</kbd> | Start [MIDI learn](../README.md#midi-learn): touch a control on your MIDI device and the matching module is placed under the cursor. |
| <kbd>g</kbd> | Collapse the selected nodes into a [group](language.md#groups). |
| <kbd>Shift</kbd> + <kbd>g</kbd> | Ungroup the selected groups, putting their contents back in place. |
| <kbd>a</kbd> | Select every module at the current level. |
| <kbd>Shift</kbd> + <kbd>a</kbd> | Clear the selection. |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Delete the selected modules, with their wires (and contents, for groups). |
| <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>c</kbd> | Copy the selected modules (with the wires between them, and contents, for groups). |
| <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>v</kbd> | Paste the copied modules under the cursor, at the current level, and select them. |
| <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>z</kbd> | Undo the last change to the patch: modules, wires, params, groups, commands and moves. |
| <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>z</kbd>, <kbd>Ctrl</kbd> + <kbd>y</kbd> | Redo. |
| <kbd>Esc</kbd> | Close the docs, the command palette or the save / load dialogs, or cancel placing a module. |

## Console

| Key | Action |
|-----|--------|
| <kbd>Enter</kbd> | Run the command. |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | Insert a new line, to write a multi-line [program](language.md). |
| <kbd>Tab</kbd> | Complete with the selected autocomplete hint: module names, param names after `@`, their options after `@param=`, output names after `}`. |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Browse the command history (from the first / last line of the input). |
| <kbd>Esc</kbd> | Dismiss the autocomplete hints. |

## Mouse

| Gesture | Action |
|---------|--------|
| Drag on the canvas | Rubber-band select nodes. |
| <kbd>Shift</kbd> + drag on the canvas | Add to the current selection. |
| Drag a node | Move it (and every selected node). |
| Drag from one inlet/outlet to another | Connect them. |
| Double-click a group | Go inside it; the breadcrumb at the top leads back up. |
| Click the pencil after a node's title (or double-click the title) | Edit its label. <kbd>Enter</kbd> or clicking away saves, <kbd>Esc</kbd> cancels, an empty label removes it. Labels follow the [naming rules](language.md#naming-rules). |
| Click the down chevron at the top left of a node's outlets | Collapse them into one row (the right chevron expands them again). Wires stay connected; expand to start a new one. |
