// Ids of nodes, params and groups: opaque strings, never parsed. Built from
// getRandomValues rather than randomUUID, which only exists in secure
// contexts (and the dev server may be reached over plain http).
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

// The key of the edge from one param to another: one edge per pair
export const edgeKey = (srcId: string, dstId: string) => `${srcId}:${dstId}`
