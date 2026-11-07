import './PatchButton.scss'

const icons = {
  save: <>
    <path d="M4.5 4.5h12l3 3v12h-15z" />
    <path d="M8 4.5v5h7v-5" />
    <rect x="7.5" y="13.5" width="9" height="6" />
  </>,
  load: <path d="M3.5 6.5v12h17v-10h-9l-2-2z" />,
}

export default function PatchButton({ kind, onClick }: { kind: 'save' | 'load', onClick: () => void }) {
  return (
    <button
      className={`patch-button patch-button--${kind}`}
      title={kind == 'save' ? 'Save patch (S)' : 'Load patch (O)'}
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        {icons[kind]}
      </svg>
    </button>
  )
}
