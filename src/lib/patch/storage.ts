import { fromSaved, Patch, PatchError, SavedPatch } from "."

// patches saved in the browser, by name, under a single localStorage key
const STORAGE_KEY = 'cecile:patches'

type Stored = Record<string, { savedAt: number, patch: SavedPatch }>

export type PatchEntry = { name: string, savedAt: number }

// where unreadable contents are moved before being written over, so a
// save never destroys patches that are only unreadable to this version
export const BACKUP_KEY_PREFIX = `${STORAGE_KEY}:unreadable:`

const isStored = (data: unknown): data is Stored =>
  typeof data === 'object' && data !== null && !Array.isArray(data)

// storage can be missing or blocked (private windows, cleared site data);
// its contents may be unreadable (corrupted, or written by something else)
const read = (): Stored => {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return isStored(data) ? data : {}
  } catch {
    return {}
  }
}

// like read, but before a write: unreadable contents are backed up first
const readForWrite = (): Stored => {
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    return {}
  }
  if (raw === null) return {}
  try {
    const data: unknown = JSON.parse(raw)
    if (isStored(data)) return data
  } catch {
    // unreadable: backed up below
  }
  try {
    localStorage.setItem(BACKUP_KEY_PREFIX + Date.now(), raw)
  } catch (e) {
    throw new PatchError(`Saved patches are unreadable and couldn't be backed up, not overwriting them: ${e instanceof Error ? e.message : e}`)
  }
  return {}
}

const write = (stored: Stored) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
  } catch (e) {
    throw new PatchError(`Couldn't save to browser storage: ${e instanceof Error ? e.message : e}`)
  }
}

export const listPatches = (): PatchEntry[] =>
  Object.entries(read())
    .map(([name, { savedAt }]) => ({ name, savedAt }))
    .toSorted((a, b) => b.savedAt - a.savedAt)

export const savePatch = (name: string, patch: SavedPatch) =>
  write({ ...readForWrite(), [name]: { savedAt: Date.now(), patch } })

export const loadPatch = (name: string): Patch => {
  const entry = read()[name]
  if (entry === undefined) throw new PatchError(`No patch named ${name}`)
  return fromSaved(entry.patch)
}

export const deletePatch = (name: string) => {
  const { [name]: _, ...rest } = readForWrite()
  write(rest)
}

export const downloadPatch = (name: string, patch: SavedPatch) => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(patch, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}.cecile.json`
  a.click()
  URL.revokeObjectURL(url)
}

export const readPatchFile = async (file: File): Promise<Patch> => {
  let data: unknown
  try {
    data = JSON.parse(await file.text())
  } catch {
    throw new PatchError(`${file.name} isn't valid JSON`)
  }
  return fromSaved(data)
}
