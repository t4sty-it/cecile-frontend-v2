import { ReactNode, useEffect } from 'react'
import './PatchDialog.scss'

// The frame shared by the save, load and settings dialogs: closes on Escape or a
// click on the backdrop.
export default function PatchDialog({ title, error, onClose, children }: {
  title: string,
  error: string | null,
  onClose: () => void,
  children: ReactNode,
}) {

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="patch-dialog" onMouseDown={e => { e.stopPropagation(); onClose() }}>
      <div className="patch-dialog__panel" onMouseDown={e => e.stopPropagation()}>
        <h1>{title}</h1>
        {children}
        {error && <div className="patch-dialog__error">{error}</div>}
      </div>
    </div>
  )
}
