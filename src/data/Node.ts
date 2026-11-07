import { Point, isPoint } from "./Point"

export interface Node {
  id: string
  name: string
  label?: string
  position: Point
  parentId?: string
  group?: boolean
  // outputs drawn as a single row, all wires leaving from it
  outputsCollapsed?: boolean
}

export function isNode(n: object): n is Node {

  const kk = Object.keys(n)

  return ['id', 'name'].every(k =>
    kk.includes(k) &&
    typeof (n[k as keyof typeof n]) === 'string'  
  ) &&
  kk.includes('position') && isPoint(n['position' as keyof typeof n])
}