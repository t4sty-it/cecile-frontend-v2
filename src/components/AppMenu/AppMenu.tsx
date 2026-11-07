import { ReactNode, useEffect, useRef, useState } from 'react'
import { MenuIcon } from '@/components/icons'
import './AppMenu.scss'

export type MenuItem = {
  label: string,
  icon: ReactNode,
  // the key that does the same, shown as a hint
  shortcut?: string,
  onSelect: () => void,
}

// The editor's actions behind one button in the top right corner; closes on
// a pick, a click elsewhere or Escape.
export default function AppMenu({ items }: { items: MenuItem[] }) {

  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onMouseDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as globalThis.Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const select = (item: MenuItem) => {
    setOpen(false)
    item.onSelect()
  }

  return (
    // stopped so opening the menu doesn't start a rubber-band selection
    <div ref={ref} className="app-menu" onMouseDown={e => e.stopPropagation()}>
      <button
        className="app-menu__toggle"
        title="Menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        <MenuIcon size={20} />
      </button>

      {open &&
        <ul className="app-menu__items" role="menu">
          {items.map(item =>
            <li key={item.label} role="none">
              <button className="app-menu__item" role="menuitem" onClick={() => select(item)}>
                {item.icon}
                <span className="app-menu__label">{item.label}</span>
                {item.shortcut && <kbd>{item.shortcut}</kbd>}
              </button>
            </li>
          )}
        </ul>
      }
    </div>
  )
}
