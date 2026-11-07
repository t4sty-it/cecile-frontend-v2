import { PatchError } from '@/lib/patch'
import { useState } from 'react'

// Runs an action, showing a PatchError's message (the only errors meant for
// the user) instead of throwing it.
export function usePatchAttempt() {
  const [error, setError] = useState<string | null>(null)

  const attempt = async (f: () => void | Promise<void>) => {
    try {
      setError(null)
      await f()
    } catch (e) {
      if (!(e instanceof PatchError)) throw e
      setError(e.message)
    }
  }

  return { error, attempt, clearError: () => setError(null) }
}
