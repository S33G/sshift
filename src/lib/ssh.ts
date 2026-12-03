const MAX_LINE = 24_000
const MAX_BLOB = 16_384
const namePattern = /^[A-Za-z0-9][A-Za-z0-9@._+-]{0,127}$/
const decoder = new TextDecoder('utf-8', {fatal: true})
const curves = new Map([['nistp256', 256], ['nistp384', 384], ['nistp521', 521]])

export function algorithmHint(line: string) {
  const word = line.slice(0, 130).split(/[ \t]/, 1)[0]
  return namePattern.test(word) ? word : '(unreadable)'
}
class Reader {
  offset = 0
  constructor(readonly bytes: Uint8Array) {}
  field() {
    if (this.bytes.length - this.offset < 4) throw new Error('Truncated SSH field length.')
    const size = new DataView(this.bytes.buffer, this.bytes.byteOffset + this.offset, 4).getUint32(0)
    this.offset += 4
    if (size > this.bytes.length - this.offset) throw new Error('Truncated SSH field.')
    const value = this.bytes.subarray(this.offset, this.offset + size)
    this.offset += size
    return value
  }
  string() { return decoder.decode(this.field()) }
  fixed(size: number) {
    const field = this.field()
    if (field.length !== size) throw new Error('Unexpected public-key field length.')
    return field
  }
  positiveMpint() {
    const field = this.field()
    if (!field.length || field[0] & 128 || (field[0] === 0 && !(field[1] & 128)))
      throw new Error('Invalid positive SSH integer.')
    const start = field[0] === 0 ? 1 : 0
    return (field.length - start - 1) * 8 + (32 - Math.clz32(field[start]))
  }
  application() {
    if (!this.field().length) throw new Error('Missing security-key application.')
  }
}

export function parseKey(line: string) {
  if (line.length > MAX_LINE || /[\r\n\u0000]/.test(line)) throw new Error('Invalid or oversized public-key record.')
  const match = /^([^ \t]+)[ \t]+([^ \t]+)(?:[ \t]+.*)?$/.exec(line)
  if (!match || !namePattern.test(match[1])) throw new Error('Expected an SSH public-key record.')
  const [, algorithm, encoded] = match
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('Invalid Base64 key blob.')
  let raw: string
  try { raw = atob(encoded) } catch { throw new Error('Invalid Base64 key blob.') }
  const canonical = btoa(raw)
  if (encoded !== canonical && encoded !== canonical.replace(/=+$/, '')) throw new Error('Invalid Base64 key blob.')
  if (raw.length > MAX_BLOB) throw new Error('Oversized key blob.')
  const blob = Uint8Array.from(raw, c => c.charCodeAt(0))
  const reader = new Reader(blob)
  if (reader.string() !== algorithm) throw new Error('Text and wire algorithm names do not match.')
  let bits: number | null = null
  let family: 'rsa' | 'dsa' | 'ed' | 'ecdsa' | 'sk-ed' | 'sk-ecdsa' | 'hybrid' | 'unknown' = 'unknown'
  switch (algorithm) {
    case 'ssh-rsa':
      reader.positiveMpint()
      bits = reader.positiveMpint()
      family = 'rsa'
      break
    case 'ssh-dss':
      bits = reader.positiveMpint()
      for (let i = 0; i < 3; i++) reader.positiveMpint()
      family = 'dsa'
      break
    case 'ssh-ed25519':
    case 'sk-ssh-ed25519@openssh.com':
      reader.fixed(32)
      bits = 256
      family = algorithm.startsWith('sk-') ? 'sk-ed' : 'ed'
      if (family === 'sk-ed') reader.application()
      break
    case 'ecdsa-sha2-nistp256':
    case 'ecdsa-sha2-nistp384':
    case 'ecdsa-sha2-nistp521':
    case 'sk-ecdsa-sha2-nistp256@openssh.com': {
      family = algorithm.startsWith('sk-') ? 'sk-ecdsa' : 'ecdsa'
      const curve = reader.string()
      bits = curves.get(curve) ?? null
      if (!bits || algorithm !== (family === 'sk-ecdsa' ? 'sk-ecdsa-sha2-' + curve + '@openssh.com' : 'ecdsa-sha2-' + curve))
        throw new Error('ECDSA key type and curve do not match.')
      const point = reader.field(), coord = Math.ceil(bits / 8)
      if (!((point[0] === 4 && point.length === 1 + coord * 2) ||
            ((point[0] === 2 || point[0] === 3) && point.length === 1 + coord)))
        throw new Error('Invalid ECDSA point encoding.')
      if (family === 'sk-ecdsa') reader.application()
      break
    }
    case 'ssh-mldsa44-ed25519':
      reader.fixed(1344)
      family = 'hybrid'
      break
  }
  if (family !== 'unknown' && reader.offset !== blob.length) throw new Error('Unexpected trailing bytes in public key.')
  return {algorithm, bits, family, blob}
}

export async function fingerprint(blob: Uint8Array<ArrayBuffer>) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', blob))
  return 'SHA256:' + btoa(String.fromCharCode(...digest)).replace(/=+$/, '')
}
