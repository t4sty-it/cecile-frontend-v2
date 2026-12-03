import { fuzzyFind } from "@/utils/fuzzyFind"

// Completions for what's being typed in the console: the last word, fuzzy
// matched against `names` (node types, templates), each completing the
// whole input.
export function hintsFor(input: string, names: string[]): string[] {
  const tail = input.split(/\W/).at(-1) ?? ''
  if (tail.length == 0) return []
  const head = input.slice(0, input.length - tail.length)
  return fuzzyFind(tail, names).map(name => head + name)
}
