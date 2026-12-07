import { describe, expect, test } from "bun:test"
import { formatSharedRef, parseSharedRef, shareUrl } from "./ref"

describe('parseSharedRef', () => {
  test('reads a github repository, with or without the #', () => {
    const ref = { provider: 'github' as const, owner: 'some-one', repo: 'acid.bass_2' }
    expect(parseSharedRef('#github:some-one/acid.bass_2')).toEqual(ref)
    expect(parseSharedRef('github:some-one/acid.bass_2')).toEqual(ref)
  })

  test('rejects anything else', () => {
    for (const hash of [
      '', '#', '#github:', '#github:owner', '#github:owner/', '#gitlab:a/b',
      '#github:a/b/c', '#github:-owner/repo', '#github:own--er/repo', '#github:owner/re po',
      '#github:owner/..', `#github:${'a'.repeat(40)}/repo`,
    ]) expect(parseSharedRef(hash)).toBeUndefined()
  })

  test('round-trips with formatSharedRef', () => {
    const ref = parseSharedRef('#github:a/b')!
    expect(parseSharedRef(formatSharedRef(ref))).toEqual(ref)
    expect(shareUrl(ref, 'https://example.org')).toBe('https://example.org/graph#github:a/b')
  })
})
