import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeApiKey, assertUsableApiKey } from '../lib/api-key.js'

test('normalizeApiKey trims surrounding whitespace', () => {
  assert.deepEqual(normalizeApiKey('  sk-abc123  '), { ok: true, value: 'sk-abc123' })
})

test('normalizeApiKey reports a blank value as empty', () => {
  assert.deepEqual(normalizeApiKey(''), { ok: false, reason: 'empty' })
  assert.deepEqual(normalizeApiKey('   \t\n '), { ok: false, reason: 'empty' })
})

test('normalizeApiKey rejects characters no HTTP header can carry', () => {
  assert.deepEqual(normalizeApiKey('sk-abc 123'), { ok: false, reason: 'illegalCharacters' })
  assert.deepEqual(normalizeApiKey('sk-abc\r\nX-Injected: 1'), { ok: false, reason: 'illegalCharacters' })
  assert.deepEqual(normalizeApiKey('sk-ключ'), { ok: false, reason: 'illegalCharacters' })
})

test('normalizeApiKey accepts the visible ASCII range', () => {
  const visible = '!"#$%&\'()*+,-./0123456789:;<=>?@AZ[\\]^_`az{|}~'
  assert.deepEqual(normalizeApiKey(visible), { ok: true, value: visible })
})

test('assertUsableApiKey returns the trimmed key', () => {
  assert.equal(assertUsableApiKey('  sk-live-key  ', 'dsh-mistral-pro', 'MISTRAL_API_KEY'), 'sk-live-key')
})

test('assertUsableApiKey throws INVALID_CREDENTIAL for a blank key', () => {
  assert.throws(
    () => assertUsableApiKey('   ', 'dsh-mistral-pro', 'MISTRAL_API_KEY'),
    (error) => {
      assert.equal(error.code, 'INVALID_CREDENTIAL')
      assert.match(error.message, /dsh-mistral-pro/)
      assert.match(error.message, /MISTRAL_API_KEY/)
      assert.match(error.message, /is blank/)
      return true
    },
  )
})

test('assertUsableApiKey throws INVALID_CREDENTIAL for an illegal key', () => {
  assert.throws(
    () => assertUsableApiKey('sk-bad key', 'dsh-mistral-pro', 'MISTRAL_API_KEY'),
    (error) => {
      assert.equal(error.code, 'INVALID_CREDENTIAL')
      assert.match(error.message, /contains characters no HTTP header can carry/)
      return true
    },
  )
})
