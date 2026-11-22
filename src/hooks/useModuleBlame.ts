import { AudioGraph } from "@/lib/audio_graph/AudioGraph"
import { startCrashGuard, watchAudioClock } from "@/lib/modules/blame"
import { notify } from "@/lib/modules/notices"
import { Imports, keyOf, registry } from "@/lib/modules/registry"
import { useCallback, useEffect, useRef } from "react"
import { useLatest } from "./useLatest"

// aliases of the worklet modules currently making sound
const runningModules = (audioGraph: AudioGraph, imports: Imports) => [...new Set(audioGraph.builtNodes()
  .map(n => n.name)
  .filter(name => imports[name]?.kind == 'worklet'))]

// Watches the audio graph for misbehaving worklet modules (see
// lib/modules/blame.ts): blocks the module behind a hang and starts over
// with a fresh audio context, and leaves breadcrumbs to name the modules
// running if the tab crashes.
export function useModuleBlame(
  audioGraph: React.MutableRefObject<AudioGraph>,
  imports: Imports,
  // the audio graph was reset and needs a reconcile
  onReset: () => void,
) {
  const importsRef = useLatest(imports)
  const onResetRef = useLatest(onReset)
  // the worklet module created or changed last, by alias: the suspect of a hang
  const lastTouched = useRef<string | undefined>()

  useEffect(() => audioGraph.current.onTouch(node => {
    if (importsRef.current[node.name]?.kind == 'worklet') lastTouched.current = node.name
  }), [audioGraph, importsRef])

  const guard = useRef<ReturnType<typeof startCrashGuard>>()

  useEffect(() => {
    const running = () => runningModules(audioGraph.current, importsRef.current)
    guard.current = startCrashGuard(() => running().map(alias => keyOf(importsRef.current[alias])))

    const stopWatching = watchAudioClock(() => audioGraph.current.context, () => {
      const aliases = running()
      if (aliases.length == 0) {
        console.warn('the audio clock stopped, with no external modules running')
        return
      }
      const suspects = lastTouched.current && aliases.includes(lastTouched.current)
        ? [lastTouched.current]
        : aliases
      suspects.forEach(alias => registry.block(keyOf(importsRef.current[alias]), 'the audio stopped responding while it was running'))
      audioGraph.current.reset()
      lastTouched.current = undefined
      onResetRef.current()
      notify(`The audio stopped responding, so ${suspects.map(a => `"${a}"`).join(', ')} ${suspects.length == 1 ? 'was' : 'were'} blocked`
        + ` and the audio restarted. Click anywhere to resume it. Blocked modules can be re-enabled from Libraries.`)
    })

    return () => {
      stopWatching()
      guard.current?.stop()
    }
  }, [audioGraph, importsRef, onResetRef])

  // call after reconciling, so the breadcrumb follows what's running
  const afterReconcile = useCallback(() => guard.current?.update(), [])

  return { afterReconcile }
}
