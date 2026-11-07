import { ReactNode } from 'react'

const Icon = ({ children }: { children: ReactNode }) =>
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
    {children}
  </svg>

export const MenuIcon = () =>
  <Icon>
    <path d="M4.5 7h15M4.5 12h15M4.5 17h15" strokeLinecap="round" />
  </Icon>

export const PaletteIcon = () =>
  <Icon>
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
  </Icon>

export const SaveIcon = () =>
  <Icon>
    <path d="M4.5 4.5h12l3 3v12h-15z" />
    <path d="M8 4.5v5h7v-5" />
    <rect x="7.5" y="13.5" width="9" height="6" />
  </Icon>

export const LoadIcon = () =>
  <Icon>
    <path d="M3.5 6.5v12h17v-10h-9l-2-2z" />
  </Icon>

export const MidiIcon = () =>
  <Icon>
    <circle cx="12" cy="12" r="10" />
    <g fill="currentColor" stroke="none">
      <circle cx="12" cy="6.5" r="1.15" />
      <circle cx="7" cy="9.8" r="1.15" />
      <circle cx="17" cy="9.8" r="1.15" />
      <circle cx="8.8" cy="15.5" r="1.15" />
      <circle cx="15.2" cy="15.5" r="1.15" />
    </g>
  </Icon>
