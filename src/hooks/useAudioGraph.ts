import { AudioGraph, NodeBuilderFunc } from "@/lib/audio_graph/AudioGraph"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

// `resolve` may change between renders: the audio graph always uses the latest
export function useAudioGraph(resolve: (name: string) => NodeBuilderFunc | undefined) {

  // the AudioGraph made on later renders is thrown away: it's cheap, its
  // AudioContext only comes with init()
  const audioGraph = useRef(new AudioGraph())

  // before the effects that reconcile
  useLayoutEffect(() => {
    audioGraph.current.resolve = resolve
  })

  const [initialized, setInitialized] = useState(false)

  useEffect(() => {
    // also resumes a context reset() made without a user gesture
    const initAudioGraph = () => {
      audioGraph.current.init()
      setInitialized(true)
    }
    window.addEventListener('click', initAudioGraph)
    return () => window.removeEventListener('click', initAudioGraph)
  }, [audioGraph])

  // leaving the editor stops the sound and frees the audio thread
  useEffect(() => {
    const graph = audioGraph.current
    return () => graph.close()
  }, [audioGraph])

  return [audioGraph, initialized] as [React.MutableRefObject<AudioGraph>, boolean]
}
