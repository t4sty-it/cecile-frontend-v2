// Messages for the user that don't come from a command they just typed: a
// module failing while playing, a crash detected at startup.
export type Notice = {
  id: number,
  message: string,
  action?: { label: string, run: () => void },
}

type Listener = (notice: Notice) => void

const listeners = new Set<Listener>()
let nextId = 0

export function notify(message: string, action?: Notice['action']) {
  const notice = { id: nextId++, message, action }
  listeners.forEach(l => l(notice))
}

export function onNotice(listener: Listener) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
