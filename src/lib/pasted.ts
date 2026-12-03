import type { PublicKey } from '../types'

export const MAX_PASTED_LENGTH = 2_000_000
const MAX_KEYS = 500
const privateKeyPattern = /-----BEGIN [A-Z0-9 -]*PRIVATE KEY(?: BLOCK)?-----|^[ \t]*PuTTY-User-Key-File-\d+:|^[ \t]*b3BlbnNzaC1rZXktdjE[A-Za-z0-9+/=]*[ \t\r]*$/im

export class PrivateKeyInputError extends Error {}

export function readPastedKeys(text: string): PublicKey[] {
  if (text.length > MAX_PASTED_LENGTH) throw new Error('Paste a smaller batch of public keys (up to 2 million characters).')
  if (privateKeyPattern.test(text)) {
    throw new PrivateKeyInputError('This paste contains private-key material and was cleared. Paste only OpenSSH public keys from .pub files.')
  }
  const entries: PublicKey[] = []
  for (const [index, line] of text.split(/\r\n|\n|\r/).entries()) {
    const key = line.trim()
    if (!key || key.startsWith('#')) continue
    if (entries.length >= MAX_KEYS) throw new Error('Paste at most 500 public keys at a time.')
    entries.push({id: index + 1, key})
  }
  if (!entries.length) throw new Error('Paste at least one OpenSSH public-key line.')
  return entries
}
