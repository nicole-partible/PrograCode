import { parser } from '@lezer/python'
import { expect, it } from 'vitest'

it('has a Python parser that survives half-typed code', () => {
  expect(parser.parse('for item in').topNode.name).toBe('Script')
})
