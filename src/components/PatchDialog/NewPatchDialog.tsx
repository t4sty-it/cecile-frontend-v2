import PatchDialog from './PatchDialog'

// Asks before replacing a patch that isn't empty with an empty one.
export default function NewPatchDialog({ onConfirm, onClose }: {
  onConfirm: () => void,
  onClose: () => void,
}) {
  return (
    <PatchDialog title="New patch" error={null} onClose={onClose}>
      <p>Start a new, empty patch? It replaces the current one, and its undo history is cleared.</p>

      <div className="patch-dialog__row">
        <button autoFocus onClick={() => { onConfirm(); onClose() }}>New patch</button>
        <button onClick={onClose}>Cancel</button>
      </div>

      <p className="patch-dialog__note">This can't be undone: save the current patch first to keep it.</p>
    </PatchDialog>
  )
}
