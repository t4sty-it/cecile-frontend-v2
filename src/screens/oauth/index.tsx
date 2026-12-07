import { useEffect } from "react"
import { readCallback, sendCallback } from "@/lib/showcase/oauth"

// Where GitHub sends the sign-in popup back: passes GitHub's answer to the
// editor that opened it (see lib/showcase/oauth.ts), then closes.
export default function OAuthCallbackPage() {
  useEffect(() => {
    sendCallback(readCallback(window.location.search))
    window.close()
  }, [])

  return (
    <div className="page" style={{ padding: '2em', textAlign: 'center' }}>
      Back to Cécile: you can close this window.
    </div>
  )
}
