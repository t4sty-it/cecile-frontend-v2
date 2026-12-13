import { describe, expect, test } from "bun:test"
import { formatLocalRef, parseLocalRef } from "./ref"

describe('parseLocalRef', () => {
  test('reads a patch name, with or without the #', () => {
    expect(parseLocalRef('#local:acid')).toBe('acid')
    expect(parseLocalRef('local:acid')).toBe('acid')
  })

  test('decodes the name', () => {
    expect(parseLocalRef('#local:my%20patch%2F2')).toBe('my patch/2')
  })

  test('rejects anything else', () => {
    for (const hash of ['', '#', '#local:', '#local:%20', '#local:%E0%A4%A', '#github:a/b'])
      expect(parseLocalRef(hash)).toBeUndefined()
  })

  test('round-trips with formatLocalRef', () => {
    for (const name of ['acid', 'my patch', 'a/b#c?d', 'Cécile ♪'])
      expect(parseLocalRef(formatLocalRef(name))).toBe(name)
  })
})
