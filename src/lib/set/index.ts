// records keyed by id: not the built-in Set, hence the name
export type IdSet<T> = Record<string, SetEntry<T>>

type SetEntry<T> = {id: string, _value: T}
function entryOf<T>(obj: T, id: string): SetEntry<T> {
  return {
    id,
    _value: obj
  }
} 

export function setOf<T>(objs: T[], id: (obj: T) => string): IdSet<T> {
  return Object.fromEntries(
    objs.map(obj => [
      id(obj),
      entryOf(obj, id(obj))
    ])
  )
}

export function union<T>(a: IdSet<T>, b: IdSet<T>): IdSet<T> {
  return {...a, ...b}
}

// lookups by key: linear in the size of `src`, whatever the size of `sub`
export function subtract<X, Y>(src: IdSet<X>, sub: IdSet<Y>): IdSet<X> {
  return Object.fromEntries(
    Object.entries(src)
      .filter(([k, _]) => !Object.hasOwn(sub, k))
    )
}

export function valuesOf<T>(set: IdSet<T>): T[] {
  return Object.values(set).map(entry => entry._value)
}

export function valueOf<T>(set: IdSet<T>, id: string): T | null {
  return Object.hasOwn(set, id) ? set[id]._value : null
}

export function outerJoin<X, Y>(a: IdSet<X>, b: IdSet<Y>): IdSet<[X|null, Y|null]> {
  const ka = Object.keys(a)
  const kb = Object.keys(b)

  const setEntries = [
    ...ka.map(k => entryOf<[X|null, Y|null]>([
      valueOf(a, k),
      valueOf(b, k)
    ], k)),

    ...kb.map(k => entryOf<[X|null, Y|null]>([
      valueOf(a, k),
      valueOf(b, k)
    ], k))
  ]

  return Object.fromEntries(
    setEntries.map(e => [e.id, e])
  )
}

export function innerJoin<X, Y>(a: IdSet<X>, b: IdSet<Y>): IdSet<[X, Y]> {
  return Object.fromEntries(
    Object.entries(a).flatMap(([k, { _value: x }]) => {
      const y = valueOf(b, k)
      return x != null && y != null ? [[k, entryOf<[X, Y]>([x, y], k)]] : []
    })
  )
}

export function filter<T>(
  set: IdSet<T>,
  filterFunction: (item: T, idx: number, items: T[]) => boolean
): IdSet<T> {
  const setValues = valuesOf(set)
  return Object.fromEntries(
    Object.entries(set)
      .filter(([_, entryValue], idx) =>
        filterFunction(entryValue._value, idx, setValues))
  )
}

export function length<T>(set: IdSet<T>): number {
  return Object.keys(set).length
}