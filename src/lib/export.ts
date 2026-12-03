import { limitations, policy, rotationWarning, statusNames, summarise } from './audit'
import type { AuditReport } from '../types'
const escape = (s: string) => s.replace(/[\\`*_{}\[\]()#+.!|<>~-]/g, '\\$&').replace(/[\r\n\t]/g, ' ')
export function exportJson(report: AuditReport) {
  return JSON.stringify({...report, summary:summarise(report.keys), policyEffectiveDate:policy.effectiveDate, limitations, rotationWarning}, null, 2) + '\n'
}
export function exportMarkdown(report: AuditReport) {
  const s = summarise(report.keys)
  const source = report.source === 'pasted' ? 'pasted public keys' : '@' + escape(report.username)
  return [
    '# SSHift public SSH key inventory: ' + source, '',
    '- Audited at (UTC): ' + escape(report.analysedAt), '- Policy: ' + escape(report.policyVersion) + ' (effective ' + policy.effectiveDate + ')',
    '- Completeness: ' + report.completeness + (report.partialReason ? ' — ' + escape(report.partialReason) : ''),
    '', '> **Rotation warning:** ' + rotationWarning, '',
    'Observed keys: ' + s.total + ' · RSA: ' + s.rsa + ' · Migration advised: ' + s.migration + ' · Manual review: ' + s.unclassified,
    'Confirmed non-RSA share: ' + (s.total ? Math.round(100*s.nonRsa/s.total) + '%' : 'Not applicable') +
      ' · Hybrid post-quantum share: ' + (s.total ? Math.round(100*s.pq/s.total) + '%' : 'Not applicable'),
    '', '## Keys', '',
    '| ' + (report.source === 'pasted' ? 'Input line' : 'ID') + ' | Algorithm | Bits | SHA-256 fingerprint | Status | Findings and advice |',
    '|---|---|---|---|---|---|',
    ...report.keys.map(k => [String(k.id), k.algorithm, String(k.keySizeBits ?? '—'), k.fingerprint ?? '—',
      statusNames[k.status], [...k.findings, ...k.recommendations].join(' ')].map(escape).join(' | ')).map(line => '| ' + line + ' |'),
    ...(report.keys.length ? [] : ['', 'No keys observed.']),
    '', '## Limitations', ...limitations.map(item => '- ' + item), ''
  ].join('\n')
}
export function download(report: AuditReport, format: 'json' | 'md') {
  const url = URL.createObjectURL(new Blob([format === 'json' ? exportJson(report) : exportMarkdown(report)], {
    type: format === 'json' ? 'application/json' : 'text/markdown;charset=utf-8'
  }))
  const link = document.createElement('a')
  link.href = url
  const name = report.source === 'pasted' ? 'pasted-keys' : report.username.toLowerCase()
  link.download = 'sshift-' + name + '-' + report.analysedAt.slice(0,10) + '.' + format
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}
