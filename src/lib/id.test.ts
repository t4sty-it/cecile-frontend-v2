import { expect, test } from "bun:test"
import { edgeKey, newId } from "./id"

test('ids are distinct 32-char hex strings', () => {
  const ids = Array.from({ length: 1000 }, newId)
  expect(new Set(ids).size).toBe(ids.length)
  ids.forEach(id => expect(id).toMatch(/^[0-9a-f]{32}$/))
})

test("edge keys don't collide when ids are concatenated differently", () => {
  expect(edgeKey('1', '23')).not.toBe(edgeKey('12', '3'))
})
