import policy from '../policies/security-policy.json'
import { algorithmHint, fingerprint, parseKey } from './ssh'
import type { AnalysedKey, AuditReport, KeyStatus, PublicKey } from '../types'

export { policy }
export const rotationWarning = 'Do not delete or overwrite existing keys. Add and test replacements first. If you suspect compromise, use trusted recovery access and follow incident-response procedures promptly.'
export const limitations = [
  'GitHub lookup covers public authentication keys only. For pasted SSH public keys, the format can be assessed without knowing where the key is used.',
  'A public inventory cannot establish compromise, passphrase strength, device use, private-key storage or negotiated session encryption.',
  'An ssh-rsa public key does not tell you whether SHA-1 or SHA-2 was used. Authentication and key exchange are separate.',
  'The parser checks SSH wire structure; it does not prove a key is usable, validate its private counterpart or verify service compatibility.'
]
export const statusNames: Record<KeyStatus, string> = {
  recommended: 'Recommended', acceptable: 'Acceptable', 'priority-migration': 'Prioritise migration',
  'migration-recommended': 'Plan migration', deprecated: 'Replace', unknown: 'Unknown format', invalid: 'Malformed'
}

export async function analyseKey(entry: PublicKey, showInvalidAlgorithm = true): Promise<AnalysedKey> {
  let parsed: ReturnType<typeof parseKey> | undefined, issue: string | undefined
  try { parsed = parseKey(entry.key) } catch (error) { issue = error instanceof Error ? error.message : 'Unrecognised record.' }
  const family = parsed?.family
  const ruleId = family === 'rsa' ? ((parsed?.bits ?? 0) < 2048 ? 'RSA-LOW' : (parsed?.bits ?? 0) < 3072 ? 'RSA-MID' : 'RSA-HIGH')
    : family === 'dsa' ? 'DSA' : family === 'ed' ? 'ED25519' : family === 'ecdsa' ? 'ECDSA' : family === 'sk-ed' ? 'SK-ED'
      : family === 'sk-ecdsa' ? 'SK-EC' : family === 'hybrid' ? 'HYBRID' : family === 'unknown' ? 'UNKNOWN' : 'INVALID'
  const rule = policy.rules[ruleId]
  return {id:entry.id, algorithm:parsed?.algorithm ?? (showInvalidAlgorithm ? algorithmHint(entry.key) : '(unreadable)'), keySizeBits:parsed?.bits ?? null,
    fingerprint:parsed ? await fingerprint(parsed.blob) : null, hardwareBackedFormat:!family || family === 'unknown' ? null : family.startsWith('sk-'),
    quantumResistant:rule.quantumResistant, ruleId, status:rule.severity as KeyStatus,
    findings:[rule.rationale, ...(issue ? [issue] : []), ...(family === 'rsa' ? [limitations[2]] : [])], recommendations:[rule.recommendation]}
}
export async function makeReport(username: string | null, keys: PublicKey[], partialReason?: string): Promise<AuditReport> {
  return {
    ...(username === null ? {source: 'pasted' as const} : {username}),
    analysedAt: new Date().toISOString(),
    policyVersion: policy.version,
    completeness: partialReason ? 'partial' : 'complete',
    ...(partialReason ? {partialReason} : {}),
    keys: await Promise.all(keys.map(key => analyseKey(key, username !== null))),
  }
}

export function summarise(keys: AnalysedKey[]) {
  const counts = new Map<string, number>()
  let rsa = 0, nonRsa = 0, pq = 0, migration = 0, urgent = 0, unclassified = 0, invalid = 0, unknown = 0
  for (const k of keys) {
    const label = k.status === 'invalid' ? 'Malformed' : k.algorithm
    counts.set(label, (counts.get(label) ?? 0) + 1)
    if (k.status === 'unknown' || k.status === 'invalid') {
      unclassified++
      if (k.status === 'unknown') unknown++
      else invalid++
    } else if (k.algorithm === 'ssh-rsa') rsa++
    else nonRsa++
    if (k.quantumResistant === true) pq++
    if (k.status === 'deprecated' || k.status === 'priority-migration') urgent++
    if (k.status === 'deprecated' || k.status === 'priority-migration' || k.status === 'migration-recommended') migration++
  }
  return {total:keys.length, counts:[...counts].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])), rsa, nonRsa, pq, migration, urgent, unclassified, invalid, unknown}
}
