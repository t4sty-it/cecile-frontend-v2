import { describe, expect, test } from "bun:test"
import { authorizeUrl, readCallback } from "./oauth"

describe('authorizeUrl', () => {
  test('asks for public_repo, back to the callback page', () => {
    const url = new URL(authorizeUrl('Ov23x', 'http://localhost:5173', 's1'))
    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'Ov23x',
      redirect_uri: 'http://localhost:5173/oauth/github',
      scope: 'public_repo',
      state: 's1',
    })
  })
})

describe('readCallback', () => {
  test('reads a granted sign-in', () => {
    expect(readCallback('?code=abc&state=s1')).toEqual({ code: 'abc', state: 's1', error: null })
  })

  test('reads a refused one, preferring the description', () => {
    expect(readCallback('?error=access_denied&error_description=The+user+has+denied&state=s1'))
      .toEqual({ code: null, state: 's1', error: 'The user has denied' })
  })
})
