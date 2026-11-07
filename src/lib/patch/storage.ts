import { fromSaved, Patch, PatchError, SavedPatch } from "."

// patches saved in the browser, by name, under a single localStorage key
const STORAGE_KEY = 'cecile:patches'

type Stored = Record<string, { savedAt: number, patch: SavedPatch }>

export type PatchEntry = { name: string, savedAt: number }

// storage can be missing or blocked (private windows, cleared site data)
const read = (): Stored => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
  } catch {
    return {}
  }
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
  write({ ...read(), [name]: { savedAt: Date.now(), patch } })

export const loadPatch = (name: string): Patch => {
  const entry = read()[name]
  if (entry === undefined) throw new PatchError(`No patch named ${name}`)
  return fromSaved(entry.patch)
}

export const deletePatch = (name: string) => {
  const { [name]: _, ...rest } = read()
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
