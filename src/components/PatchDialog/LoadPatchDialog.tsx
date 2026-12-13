import { Patch } from '@/lib/patch'
import { deletePatch, listPatches, loadPatch, readPatchFile } from '@/lib/patch/storage'
import { useRef, useState } from 'react'
import PatchDialog from './PatchDialog'
import { DeleteIcon } from '@/components/icons'
import { usePatchAttempt } from './usePatchAttempt'

// Loads a patch saved in the browser, or imports one from a file.
export default function LoadPatchDialog({
  onLoad,
  onDeleted,
  onClose,
}: {
  // may fetch the modules the patch imports first; `stored` tells a patch
  // saved in the browser from an imported file
  onLoad: (patch: Patch, name: string, stored: boolean) => void | Promise<void>,
  onDeleted: (name: string) => void,
  onClose: () => void,
}) {

  const [entries, setEntries] = useState(listPatches)
  const { error, attempt } = usePatchAttempt()
  const fileInput = useRef<HTMLInputElement>(null)

  const load = (name: string) => attempt(async () => {
    await onLoad(loadPatch(name), name, true)
    onClose()
  })

  const remove = (name: string) => attempt(() => {
    deletePatch(name)
    setEntries(listPatches())
    onDeleted(name)
  })

  const importFile = (file: File) => attempt(async () => {
    await onLoad(await readPatchFile(file), file.name.replace(/(\.cecile)?\.json$/, ''), false)
    onClose()
  })

  return (
    <PatchDialog title="Load patch" error={error} onClose={onClose}>
      {entries.length === 0
        ? <p className="patch-dialog__note">No patches saved in this browser yet.</p>
        : <ul className="patch-dialog__list">
          {entries.map(entry =>
            <li key={entry.name}>
              <button className="patch-dialog__load" onClick={() => load(entry.name)}>
                <span>{entry.name}</span>
                <time>{new Date(entry.savedAt).toLocaleString()}</time>
              </button>
              <button title="Delete" onClick={() => remove(entry.name)}><DeleteIcon /></button>
            </li>
          )}
        </ul>
      }

      <div className="patch-dialog__row">
        <button onClick={() => fileInput.current?.click()}>Import file…</button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={e => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) importFile(file)
          }}
        />
      </div>

      <p className="patch-dialog__note">
        Loading replaces the current patch and clears the undo history:
        save the current patch first to keep it.
        Audio files in sample modules need picking again.
      </p>
    </PatchDialog>
  )
}
