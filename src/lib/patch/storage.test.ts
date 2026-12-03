import { beforeEach, describe, expect, test } from "bun:test"
import { emptyPatch, toSaved } from "."
import { BACKUP_KEY_PREFIX, deletePatch, listPatches, savePatch } from "./storage"

// a Map-backed stand-in for the browser's localStorage
const items = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => items.get(k) ?? null,
  setItem: (k: string, v: string) => { items.set(k, v) },
  removeItem: (k: string) => { items.delete(k) },
  clear: () => items.clear(),
  key: (i: number) => [...items.keys()][i] ?? null,
  get length() { return items.size },
} as Storage

const KEY = 'cecile:patches'
const backups = () => [...items.keys()].filter(k => k.startsWith(BACKUP_KEY_PREFIX))

describe('patch storage', () => {
  beforeEach(() => items.clear())

  test('saves and lists patches', () => {
    savePatch('a', toSaved(emptyPatch))
    savePatch('b', toSaved(emptyPatch))
    expect(listPatches().map(e => e.name).toSorted()).toEqual(['a', 'b'])
    deletePatch('a')
    expect(listPatches().map(e => e.name)).toEqual(['b'])
  })

  test('unreadable contents are listed as empty', () => {
    items.set(KEY, '{not json')
    expect(listPatches()).toEqual([])
  })

  test('unreadable contents are backed up before a save writes over them', () => {
    items.set(KEY, '{not json')
    savePatch('a', toSaved(emptyPatch))
    expect(backups().map(k => items.get(k))).toEqual(['{not json'])
    expect(listPatches().map(e => e.name)).toEqual(['a'])
  })

  test('contents that are not a record of patches are backed up too', () => {
    items.set(KEY, '[1, 2]')
    deletePatch('a')
    expect(backups().map(k => items.get(k))).toEqual(['[1, 2]'])
  })

  test('readable contents are kept, with no backup', () => {
    savePatch('a', toSaved(emptyPatch))
    savePatch('b', toSaved(emptyPatch))
    expect(backups()).toEqual([])
    expect(listPatches()).toHaveLength(2)
  })
})
