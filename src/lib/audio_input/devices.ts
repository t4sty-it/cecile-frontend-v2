import { fuzzyFind } from "@/utils/fuzzyFind"

// device labels stay empty until the page holds microphone permission, so
// listeners are told to re-enumerate once a stream has been granted
const permissionEvents = new EventTarget()

export function notifyAudioInputPermission() {
  permissionEvents.dispatchEvent(new Event('granted'))
}

export function onAudioInputsChange(listener: () => void): () => void {
  const media = navigator.mediaDevices
  media?.addEventListener('devicechange', listener)
  permissionEvents.addEventListener('granted', listener)
  return () => {
    media?.removeEventListener('devicechange', listener)
    permissionEvents.removeEventListener('granted', listener)
  }
}

export async function listAudioInputs(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices.filter(d => d.kind === 'audioinput')
}

export function findAudioInput(devices: MediaDeviceInfo[], search: string): MediaDeviceInfo | undefined {
  if (!search) return undefined
  const exact = devices.find(d => d.label === search)
  if (exact) return exact
  try {
    const match = fuzzyFind(search, devices.map(d => d.label))[0]
    return devices.find(d => d.label === match)
  } catch {
    // fuzzyFind builds regexps from the search string
    return undefined
  }
}
