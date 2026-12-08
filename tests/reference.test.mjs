import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('canonical reference remains byte-for-byte unchanged', () => {
  const file = readFileSync(new URL('../LastCart-v3.html', import.meta.url))
  assert.equal(createHash('sha256').update(file).digest('hex'),
    '269437b2f8f9b6ffa0d6678805bdf52d128f349f16c69ab51a8bdc737333c1c3')
})
