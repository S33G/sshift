import { expect, it } from 'vitest'
import { MAX_PASTED_LENGTH, PrivateKeyInputError, readPastedKeys } from '../lib/pasted'

it('keeps original line numbers and handles common line endings', () => {
  expect(readPastedKeys('\r\n # note\r  ssh-ed25519 AAAA \n\nssh-rsa BBBB'))
    .toEqual([{id: 3, key: 'ssh-ed25519 AAAA'}, {id: 5, key: 'ssh-rsa BBBB'}])
})

it.each([
  '-----BEGIN OPENSSH PRIVATE KEY-----',
  '-----BEGIN ENCRYPTED PRIVATE KEY-----',
  '-----BEGIN PGP PRIVATE KEY BLOCK-----',
  '  PuTTY-User-Key-File-3: ssh-rsa',
  '  b3BlbnNzaC1rZXktdjEAAAA=',
])('rejects private-key material in a mixed batch', marker => {
  expect(() => readPastedKeys('ssh-ed25519 AAAA\n' + marker + '\n')).toThrow(PrivateKeyInputError)
})

it('rejects empty and oversized batches', () => {
  expect(() => readPastedKeys(' # comment\n ')).toThrow(/at least one/)
  expect(() => readPastedKeys('ssh-rsa AAAA\n'.repeat(501))).toThrow(/at most 500/)
  expect(() => readPastedKeys('a'.repeat(MAX_PASTED_LENGTH + 1))).toThrow(/smaller batch/)
})
