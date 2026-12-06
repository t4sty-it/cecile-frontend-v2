import { expect, test } from 'bun:test'
import { paramRowCount } from './layout'

test('the first default inlet and outlet take no row', () => {
  const p = (name: string, type: string) => ({ name, type })
  expect(paramRowCount([p('input', 'input'), p('freq', 'input'), p('output', 'output')])).toBe(1)
  expect(paramRowCount([p('input', 'input'), p('input', 'input')])).toBe(1)
  // only inputs named input and outputs named output
  expect(paramRowCount([p('input', 'param'), p('input', 'output')])).toBe(2)
})
