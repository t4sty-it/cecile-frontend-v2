import { SavedPatch } from '@/lib/patch'
import { downloadPatch, listPatches, savePatch } from '@/lib/patch/storage'
import { FormEventHandler, useState } from 'react'
import PatchDialog from './PatchDialog'
import { usePatchAttempt } from './usePatchAttempt'
import PublishSection from './PublishSection'
import { SharedRef } from '@/lib/showcase/ref'

// Saves the current patch to the browser under a name, or exports it as a file.
export default function SavePatchDialog({
  name: initialName,
  serialize,
  onSaved,
  onPublished,
  onClose,
}: {
  // the name the patch was last saved or loaded under, to prefill
  name: string,
  serialize: () => SavedPatch,
  onSaved: (name: string) => void,
  onPublished: (ref: SharedRef) => void,
  onClose: () => void,
}) {

  const [name, setName] = useState(initialName)
  const [taken] = useState(() => listPatches().map(e => e.name))
  const { error, attempt, clearError } = usePatchAttempt()

  const trimmed = name.trim()

  const save: FormEventHandler = e => {
    e.preventDefault()
    if (trimmed === '') return
    attempt(() => {
      savePatch(trimmed, serialize())
      onSaved(trimmed)
      onClose()
    })
  }

  return (
    <PatchDialog title="Save patch" error={error} onClose={onClose}>
      <form className="patch-dialog__row" onSubmit={save}>
        <input
          autoFocus
          placeholder="Patch name"
          value={name}
          onChange={e => { setName(e.target.value); clearError() }}
        />
        <button type="submit" disabled={trimmed === ''}>
          {taken.includes(trimmed) ? 'Overwrite' : 'Save'}
        </button>
        <button
          type="button"
          title="Download as a .json file"
          disabled={trimmed === ''}
          onClick={() => downloadPatch(trimmed, serialize())}
        >
          Export
        </button>
      </form>

      <p className="patch-dialog__note">Audio files picked in sample modules aren't saved.</p>

      <PublishSection name={trimmed || initialName} serialize={serialize} onPublished={onPublished} />
    </PatchDialog>
  )
}
