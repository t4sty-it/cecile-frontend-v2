import { Patch } from '@/lib/patch'
import { describePatch } from '@/lib/patch/describe'
import { keyOf } from '@/lib/modules/registry'
import { fetchShared } from '@/lib/showcase/github'
import { formatSharedRef, repositoryUrl, SharedRef } from '@/lib/showcase/ref'
import { useEffect, useState } from 'react'
import PatchDialog from './PatchDialog'
import { usePatchAttempt } from './usePatchAttempt'

// Asks before loading a patch someone shared: it's fetched and validated
// first, so what's listed is exactly what loads.
export default function OpenSharedDialog({ sharedRef, onLoad, onCancel }: {
  sharedRef: SharedRef,
  onLoad: (patch: Patch, name: string) => void | Promise<void>,
  onCancel: () => void,
}) {

  const [patch, setPatch] = useState<Patch | null>(null)
  const { error, attempt } = usePatchAttempt()
  const name = formatSharedRef(sharedRef)

  useEffect(() => {
    let cancelled = false
    attempt(async () => {
      const fetched = await fetchShared(sharedRef)
      if (!cancelled) setPatch(fetched)
    })
    return () => { cancelled = true }
    // attempt is a new function every render; the ref is what matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name])

  const description = patch && describePatch(patch)

  return (
    <PatchDialog title="Open shared patch" error={error} onClose={onCancel}>
      <p>
        You are about to load{' '}
        <a href={repositoryUrl(sharedRef)} target="_blank" rel="noopener noreferrer">
          {sharedRef.owner}/{sharedRef.repo}
        </a>
        {' '}from GitHub.
      </p>

      {patch == null && !error && <p className="patch-dialog__note">Fetching the patch…</p>}

      {description &&
        <>
          <p>
            <b>Beware!</b> Anyone can share a patch, nobody reviews them. The patch you are about to load will:
          </p>

          <ul className="patch-dialog__warnings">
            {description.modules.length == 0
              ? <li>download <b>no</b> third-party libraries</li>
              : <li>
                download {description.modules.length == 1 ? 'a library' : `${description.modules.length} libraries`} from npm:
                <ul>
                  {description.modules.map(({ alias, ref, local }) =>
                    <li key={alias}>
                      {local
                        ? <code>{keyOf(ref)}</code>
                        // the exact version the patch loads, not the latest
                        : <a href={`https://www.npmjs.com/package/${ref.package}/v/${ref.version}`} target="_blank" rel="noopener noreferrer">
                          <code>{keyOf(ref)}</code>
                        </a>
                      }
                      {ref.kind == 'worklet' && <strong> runs its own code</strong>}
                      {local && <strong> from a server on this computer</strong>}
                    </li>
                  )}
                </ul>
              </li>
            }
            {description.recordsAudio && <li><strong>records audio</strong>: asks for the microphone</li>}
            {description.readsMidi && <li>listen to MIDI devices</li>}
            <li>{description.playsAudio ? 'play audio' : 'play no audio'}</li>
          </ul>

          <div className="patch-dialog__row">
            <button autoFocus onClick={() => attempt(() => onLoad(patch, sharedRef.repo))}>Load patch</button>
            <button onClick={onCancel}>Cancel</button>
          </div>

          <p className="patch-dialog__note">Loading replaces the current patch and clears the undo history: save the current patch first to keep it.</p>
        </>
      }
    </PatchDialog>
  )
}
