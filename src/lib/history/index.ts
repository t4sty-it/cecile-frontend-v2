export type History<T> = { entries: T[], current: number }

export const init = <T>(value: T): History<T> => ({
  entries: [value],
  current: 0
})

export const navigate = <T>(h: History<T>, steps: number): History<T> =>
  (
    steps == 0 ||
    h.current == 0 && steps < 0 ||
    h.current == h.entries.length - 1 && steps > 0
  ) ? h :
  ({
    ...h,
    current: Math.max(0, Math.min(h.entries.length - 1, steps + h.current))
  })

// how many steps undo can go back: every entry holds a whole patch,
// samples (Files) included
export const MAX_ENTRIES = 200

// pushing the present value is a no-op, so committing without changes adds
// no step; past MAX_ENTRIES, the oldest entries are dropped
export const push = <T>(h: History<T>, value: T): History<T> => {
  if (value === present(h)) return h
  const entries = [...h.entries.slice(0, h.current + 1), value].slice(-MAX_ENTRIES)
  return { entries, current: entries.length - 1 }
}

export const present = <T>(h: History<T>): T => h.entries.at(h.current)!
