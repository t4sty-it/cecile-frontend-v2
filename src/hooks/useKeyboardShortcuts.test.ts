import { expect, test } from "bun:test"
import { indexOfShortcut, shortcutIndexOf } from "./useKeyboardShortcuts"

const event = (key: string, mods: { shift?: boolean, ctrl?: boolean, meta?: boolean, alt?: boolean } = {}, code = '') => ({
  key, code, shiftKey: !!mods.shift, ctrlKey: !!mods.ctrl, altKey: !!mods.alt, metaKey: !!mods.meta,
})

test('an event matches the shortcut of its modifiers and key, in any order', () => {
  expect(shortcutIndexOf(event('z', { ctrl: true, shift: true })))
    .toBe(indexOfShortcut(['Control', 'Shift', 'z']))
  expect(shortcutIndexOf(event('Z', { shift: true, ctrl: true })))
    .toBe(indexOfShortcut(['Shift', 'Control', 'z']))
})

test('a plain letter is not the same shortcut as with a modifier', () => {
  expect(shortcutIndexOf(event('a'))).toBe(indexOfShortcut(['a']))
  expect(shortcutIndexOf(event('A', { shift: true }))).not.toBe(indexOfShortcut(['a']))
})

test('space, delete and backspace are keys', () => {
  expect(shortcutIndexOf(event(' ', {}, 'Space'))).toBe(indexOfShortcut(['Space']))
  expect(shortcutIndexOf(event('Backspace'))).toBe(indexOfShortcut(['Backspace']))
})

test('a lone modifier or an unmapped key is no shortcut', () => {
  expect(shortcutIndexOf(event('Control', { ctrl: true }, 'ControlLeft'))).toBeNull()
  expect(shortcutIndexOf(event('1'))).toBeNull()
})
