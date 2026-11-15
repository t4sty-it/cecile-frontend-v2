import { AudioValue, CustomAudioNode } from "../custom";
import { Node } from "../node";
import { findAudioInput, listAudioInputs, notifyAudioInputPermission, onAudioInputsChange } from "@/lib/audio_input/devices";

export const input: Node = {
  category: 'Sources',
  params: () => [
    {
      // fuzzy-matched against device labels; empty = system default
      name: 'device',
      type: 'param',
      dataType: 'string',
      dynamicOptions: 'audio-input-device',
      value: ''
    },
    {
      name: 'gain',
      type: 'input',
      dataType: 'number',
      value: 1
    },
    {
      name: 'output',
      type: 'output',
      dataType: 'signal'
    }
  ],

  build: actx => new Input(actx)
}

class Input extends CustomAudioNode {

  private search = ''
  private deviceId?: string
  private stream?: MediaStream
  private source?: MediaStreamAudioSourceNode
  private detached = false
  // bumped on every attach so a slow getUserMedia can't win over a newer one
  private request = 0
  private readonly unsubscribe: () => void

  constructor(actx: AudioContext) {
    super(actx)

    const device = Object.defineProperty({} as AudioValue, 'value', {
      enumerable: true,
      get: () => this.search,
      set: (v: string) => { this.search = v; this.attach(true) }
    })

    this.unsubscribe = onAudioInputsChange(() => this.attach(false))
    this.attach(true)

    this.params = {
      device,
      gain: this.out.gain,
      output: this.out,
    }
  }

  private async attach(force: boolean) {
    const request = ++this.request
    const devices = await listAudioInputs().catch(() => [])
    if (this.detached || request !== this.request) return

    // until permission is granted labels are empty and nothing matches:
    // fall back to the default device, which also triggers the prompt
    const deviceId = findAudioInput(devices, this.search)?.deviceId
    if (!force && this.stream && deviceId === this.deviceId) return

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          // music, not a voice call
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        }
      })
    } catch (err) {
      console.error('audio input unavailable', err)
      return
    }

    if (this.detached || request !== this.request) {
      stopStream(stream)
      return
    }

    this.release()
    this.deviceId = deviceId
    this.stream = stream
    this.source = new MediaStreamAudioSourceNode(this.context as AudioContext, { mediaStream: stream })
    this.source.connect(this.out)
    notifyAudioInputPermission()
  }

  private release() {
    this.source?.disconnect()
    this.source = undefined
    if (this.stream) stopStream(this.stream)
    this.stream = undefined
  }

  public dispose() {
    this.detached = true
    this.unsubscribe()
    this.release()
    super.dispose()
  }
}

function stopStream(stream: MediaStream) {
  stream.getTracks().forEach(track => track.stop())
}
