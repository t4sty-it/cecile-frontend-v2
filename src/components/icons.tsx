import {
  ChevronDown, ChevronRight, CircleQuestionMark, FilePlus, FolderOpen, KeyboardMusic,
  LayoutGrid, LucideIcon, LucideProps, Maximize2, Menu, Package, Pencil, Save, Settings, Sparkles, Star, Trash, X,
} from 'lucide-react'

// every icon in the app comes from here, so they share one size and stroke;
// `size` defaults to 1em so an icon follows the font size of its button
const icon = (Icon: LucideIcon) => {
  const AppIcon = (props: LucideProps) =>
    <Icon size="1em" strokeWidth={1.75} aria-hidden {...props} />
  AppIcon.displayName = Icon.displayName
  return AppIcon
}

export const MenuIcon = icon(Menu)
export const PaletteIcon = icon(LayoutGrid)
export const NewIcon = icon(FilePlus)
export const SaveIcon = icon(Save)
export const LoadIcon = icon(FolderOpen)
export const MidiIcon = icon(KeyboardMusic)
export const DeleteIcon = icon(Trash)
export const EditIcon = icon(Pencil)
export const OpenIcon = icon(Maximize2)
export const ExpandIcon = icon(ChevronRight)
export const CollapseIcon = icon(ChevronDown)
export const HelpIcon = icon(CircleQuestionMark)
export const CloseIcon = icon(X)
export const LibrariesIcon = icon(Package)
export const StarIcon = icon(Star)
export const ShowcaseIcon = icon(Sparkles)
export const SettingsIcon = icon(Settings)
