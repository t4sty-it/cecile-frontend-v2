import { describe, expect, test } from "bun:test"
import { Node } from "@/data/Node"
import { ModuleRef } from "@/lib/modules/registry"
import { describePatch } from "./describe"
import { emptyPatch } from "."

const node = (id: string, name: string, extra: Partial<Node> = {}): Node =>
  ({ id, name, position: { x: 0, y: 0 }, ...extra })

const ref = (pkg: string, kind: ModuleRef['kind'] = 'worklet'): ModuleRef =>
  ({ package: pkg, version: '1.0.0', kind, integrity: 'sha256-x' })

describe('describePatch', () => {
  test('an empty patch does nothing', () => {
    expect(describePatch(emptyPatch)).toEqual({ modules: [], recordsAudio: false, playsAudio: false, readsMidi: false })
  })

  test('finds the devices the nodes open, inside groups too', () => {
    const d = describePatch({
      ...emptyPatch,
      nodes: [node('g', 'group', { group: true }), node('i', 'input', { parentId: 'g' }), node('o', 'out'), node('m', 'midi-note-in')],
    })
    expect(d.recordsAudio).toBe(true)
    expect(d.playsAudio).toBe(true)
    expect(d.readsMidi).toBe(true)
  })

  test('lists the modules, telling apart the local ones', () => {
    const d = describePatch({
      ...emptyPatch,
      modules: { euclid: ref('cecile-euclid'), dev: ref('http://localhost:5173', 'abstraction') },
    })
    expect(d.modules).toEqual([
      { alias: 'euclid', ref: ref('cecile-euclid'), local: false },
      { alias: 'dev', ref: ref('http://localhost:5173', 'abstraction'), local: true },
    ])
  })
})
