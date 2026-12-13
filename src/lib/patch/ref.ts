// A patch saved in this browser, named in the editor's url hash
// (`/graph#local:name`), so a reload reopens it. Only this browser has it:
// unlike a shared ref (lib/showcase/ref), it's no use passed around.

// accepts the hash with or without its `#`; undefined for anything else
export function parseLocalRef(hash: string): string | undefined {
  const match = hash.replace(/^#/, '').match(/^local:(.+)$/)
  if (!match) return undefined
  try {
    const name = decodeURIComponent(match[1])
    return name.trim() === '' ? undefined : name
  } catch {
    // a malformed escape
    return undefined
  }
}

export const formatLocalRef = (name: string) => `local:${encodeURIComponent(name)}`
