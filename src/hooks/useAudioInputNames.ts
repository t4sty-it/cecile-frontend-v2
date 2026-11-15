import { useEffect, useState } from "react"
import { listAudioInputs, onAudioInputsChange } from "@/lib/audio_input/devices"

export function useAudioInputNames(enabled: boolean): string[] {
  const [names, setNames] = useState<string[]>([])

  useEffect(() => {
    if (!enabled) return

    let disposed = false

    const update = () => {
      listAudioInputs()
        .then(devices => {
          if (!disposed) setNames(devices.map(d => d.label).filter(label => label !== ''))
        })
        .catch(err => console.error('audio inputs unavailable', err))
    }

    const unsubscribe = onAudioInputsChange(update)
    update()

    return () => {
      disposed = true
      unsubscribe()
    }
  }, [enabled])

  return names
}
