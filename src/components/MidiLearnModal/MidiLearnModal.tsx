import './MidiLearnModal.scss'

// shown while MIDI learn waits for a message
export default function MidiLearnModal({ cancel }: { cancel: () => void }) {
  return (
    <div className="midi-learn-modal">
      <div className="midi-learn-modal__box">
        <p className="midi-learn-modal__title">Learning MIDI&hellip;</p>
        <p>Wiggle a control on your MIDI device</p>
        <button onClick={cancel}>Cancel</button>
      </div>
    </div>
  )
}
