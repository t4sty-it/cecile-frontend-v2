import { useEffect } from "react"
import { useLatest } from "./useLatest"

type Char = 'q'|'w'|'e'|'r'|'t'|'y'|'u'|'i'|'o'|'p'|'a'|'s'|'d'|'f'|'g'|'h'|'j'|'k'|'l'|'z'|'x'|'c'|'v'|'b'|'n'|'m'
type Modifier = 'Control' | 'Alt' | 'Shift' | 'Meta'
type Key = Char | 'Space' | 'Delete' | 'Backspace'

// modifiers held, plus one key
export type Shortcut = [...Modifier[], Key]

type ShortcutAction = (e: KeyboardEvent) => void

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'>

// Uses the printed letter (e.key) so shortcuts stay mnemonic on any layout;
// lowercased because Shift+a gives e.key 'A'.
const keyOf = (e: KeyEventLike): Key | null => {
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase() as Char
  if (e.code === 'Space') return 'Space'
  if (e.key === 'Backspace') return 'Backspace'
  if (e.key === 'Delete') return 'Delete'
  return null
}

const indexOf = (keys: string[]) => keys.toSorted().join('+')

// the index of the shortcut an event makes, null for a lone modifier or an
// unmapped key
export function shortcutIndexOf(e: KeyEventLike): string | null {
  const key = keyOf(e)
  if (key == null) return null
  const held: Modifier[] = [
    ...(e.shiftKey ? ['Shift' as const] : []),
    ...(e.ctrlKey ? ['Control' as const] : []),
    ...(e.altKey ? ['Alt' as const] : []),
    ...(e.metaKey ? ['Meta' as const] : []),
  ]
  return indexOf([...held, key])
}

export const indexOfShortcut = (shortcut: Shortcut) => indexOf(shortcut)

// Typing in a text field must not trigger shortcuts (Backspace would delete
// the selection while editing a param).
const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

// text selected on the page (e.g. in the docs) keeps the browser's copy.
// Only actual text counts: a range over user-select: none elements (the
// nodes) is not collapsed but selects nothing to copy.
const hasTextSelection = () => (window.getSelection()?.toString() ?? '') !== ''
const isCopy = (e: KeyEventLike) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c'

// Fires on keydown, like the browser's own shortcuts. A held key repeats
// only shortcuts with Control or Meta (undo, redo, paste), not the ones
// that open things.
export function useKeyboardShortcuts(shortcuts: [Shortcut, ShortcutAction][]) {

  const actions = Object.fromEntries(shortcuts.map(([shortcut, action]) => [indexOfShortcut(shortcut), action]))
  const actionsRef = useLatest(actions)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return
      const index = shortcutIndexOf(e)
      const action = index == null ? undefined : actionsRef.current[index]
      if (action == null) return
      const withCommand = e.ctrlKey || e.metaKey
      if (e.repeat && !withCommand) return
      if (isCopy(e) && hasTextSelection()) return
      e.preventDefault()
      e.stopPropagation()
      action(e)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [actionsRef])
}
