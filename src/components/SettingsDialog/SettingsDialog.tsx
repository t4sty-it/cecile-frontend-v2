import PatchDialog from '@/components/PatchDialog/PatchDialog'
import { defaultLatencyHint, LATENCY_HINTS, LatencyHint } from '@/lib/settings'
import './SettingsDialog.scss'

// Preferences kept in this browser. Changing the latency restarts the audio
// engine, which may be heard as a short gap.
export default function SettingsDialog({ latencyHint, onLatencyHint, latency, onClose }: {
  latencyHint: LatencyHint,
  onLatencyHint: (hint: LatencyHint) => void,
  // the running context's, in seconds; re-read on every render
  latency: () => number | undefined,
  onClose: () => void,
}) {

  const fallback = defaultLatencyHint()
  const current = latency()

  return (
    <PatchDialog title="Settings" error={null} onClose={onClose}>
      <fieldset className="settings-dialog__group">
        <legend>Audio latency</legend>
        {LATENCY_HINTS.map(hint =>
          <label key={hint.value} className="settings-dialog__option">
            <input
              type="radio"
              name="latency"
              value={hint.value}
              checked={latencyHint === hint.value}
              onChange={() => onLatencyHint(hint.value)}
            />
            <span>
              <strong>{hint.label}</strong>
              {hint.value === fallback && ' (default on this device)'}
              <small>{hint.description}</small>
            </span>
          </label>
        )}
      </fieldset>
      <p className="patch-dialog__note">
        {current === undefined
          ? 'Lower it if you hear crackles or dropouts. Applies once audio starts.'
          : `Lower it if you hear crackles or dropouts. Current output latency: ${Math.round(current * 1000)} ms.`}
      </p>
    </PatchDialog>
  )
}
