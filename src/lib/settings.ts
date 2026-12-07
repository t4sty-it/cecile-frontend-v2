// User preferences kept in this browser (not in the patch).

export type LatencyHint = 'interactive' | 'balanced' | 'playback'

export const LATENCY_HINTS: { value: LatencyHint, label: string, description: string }[] = [
  {
    value: 'interactive',
    label: 'Low',
    description: 'Smallest buffer, for playing live. May crackle on phones and busy machines.',
  },
  {
    value: 'balanced',
    label: 'Balanced',
    description: 'A compromise between latency and dropouts.',
  },
  {
    value: 'playback',
    label: 'Safe',
    description: 'Largest buffer, fewest dropouts. Noticeable delay when playing live.',
  },
]

const LATENCY_KEY = 'cecile:settings:latencyHint'

const isLatencyHint = (v: unknown): v is LatencyHint =>
  LATENCY_HINTS.some(h => h.value === v)

// phones and tablets: their small default audio buffers drop out easily
const isTouchDevice = () =>
  typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export const defaultLatencyHint = (): LatencyHint =>
  isTouchDevice() ? 'playback' : 'interactive'

// storage can be missing or blocked (private windows, cleared site data)
export function readLatencyHint(): LatencyHint {
  try {
    const stored = localStorage.getItem(LATENCY_KEY)
    if (isLatencyHint(stored)) return stored
  } catch {
    // fall through to the default
  }
  return defaultLatencyHint()
}

export function writeLatencyHint(hint: LatencyHint) {
  try {
    localStorage.setItem(LATENCY_KEY, hint)
  } catch {
    // kept for this session only
  }
}
