import { limitations, statusNames, summarise } from '../lib/audit'
import { download } from '../lib/export'
import type { AuditReport } from '../types'
import { Warning } from './Guide'

type ReportProps = {
  report: AuditReport
  demo: boolean
  copied: string
  copy: (text: string, id: string) => void
}

function percent(count: number, total: number) {
  return Math.round(count * 100 / total) + '%'
}

const auditTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
})

export function Report({ report, demo, copied, copy }: ReportProps) {
  const summary = summarise(report.keys)
  const pasted = report.source === 'pasted'
  const title = demo ? 'Example inventory' : pasted ? 'Pasted key inventory' : '@' + report.username

  function share() {
    if (report.source === 'pasted') return
    const url = new URL(window.location.pathname, window.location.origin)
    url.searchParams.set('user', report.username)
    copy(url.href, 'share')
  }

  return (
    <section className="report" id="report" aria-labelledby="report-title">
      <h2 id="report-title" tabIndex={-1}>{title}</h2>
      <p className="report-meta muted">
        <span>{demo ? 'Sample data' : <time dateTime={report.analysedAt}>{auditTime.format(new Date(report.analysedAt))} UTC</time>}</span>
        <span>Policy {report.policyVersion}</span>
        {!demo && <strong>{report.completeness === 'partial' ? 'Partial inventory' : 'Complete inventory'}</strong>}
      </p>
      {!demo && (
        <div className="actions">
          <button type="button" onClick={() => download(report, 'json')}>JSON</button>
          <button type="button" onClick={() => download(report, 'md')}>Markdown</button>
          <button type="button" onClick={() => window.print()}>Print / PDF</button>
          {!pasted && <button type="button" onClick={share}>{copied === 'share' ? 'Copied' : 'Share'}</button>}
        </div>
      )}
      {report.partialReason && <p className="notice">{report.partialReason} Counts cover the keys retrieved.</p>}
      {summary.total === 0 && (
        <p>{report.completeness === 'partial'
          ? 'No keys were retrieved before the audit became partial.'
          : 'No public SSH authentication keys found. Percentage metrics are not applicable.'}</p>
      )}
      {summary.total > 0 && (
        <>
          <p className="metrics">
            <span><strong>{summary.total}</strong> {summary.total === 1 ? 'key' : 'keys'}</span>
            <span><strong>{summary.rsa}</strong> RSA</span>
            <span><strong>{summary.migration}</strong> migration advised ({summary.urgent} high priority)</span>
            <span><strong>{percent(summary.nonRsa, summary.total)}</strong> confirmed non-RSA</span>
            <span><strong>{percent(summary.pq, summary.total)}</strong> hybrid post-quantum</span>
          </p>
          <details>
            <summary>Algorithm counts</summary>
            <ul>
              {summary.counts.map(([algorithm, count]) => (
                <li key={algorithm}><code>{algorithm}</code> × {count}</li>
              ))}
            </ul>
          </details>
          {summary.unclassified > 0 && (
            <p className="notice">
              Manual review: {summary.unknown} unknown and {summary.invalid} malformed.
              Percentages use the total number of observed keys.
            </p>
          )}
        </>
      )}
      <Warning/>
      {summary.total > 0 && (
        <div className="table-scroll" role="region" aria-label="Key inventory" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">{pasted ? 'Algorithm / input line' : 'Algorithm / ID'}</th>
                <th scope="col">Bits</th>
                <th scope="col">SHA-256 fingerprint</th>
                <th scope="col">Assessment</th>
              </tr>
            </thead>
            <tbody>
              {report.keys.map(key => (
                <tr key={key.id}>
                  <th scope="row"><code>{key.algorithm}</code><small>{pasted ? 'Line ' : '#'}{key.id}</small></th>
                  <td className="numeric">{key.keySizeBits ?? '—'}</td>
                  <td>
                    {key.fingerprint ? (
                      <div className="fingerprint">
                        <code>{key.fingerprint}</code>
                        <button type="button" className="text-button" aria-label={'Copy fingerprint for key ' + key.id}
                          onClick={() => copy(key.fingerprint!, String(key.id))}>
                          {copied === String(key.id) ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    ) : 'Unavailable'}
                  </td>
                  <td>
                    <strong>{key.quantumResistant ? 'Hybrid PQ candidate' : statusNames[key.status]}</strong>
                    <p className="print-only">{key.recommendations[0]}</p>
                    <details className="key-notes">
                      <summary>Details</summary>
                      <p>{key.recommendations[0]}</p>
                      <ul>{key.findings.map(finding => <li key={finding}>{finding}</li>)}</ul>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="print-only">
        <h3>Limitations</h3>
        <ul>{limitations.map(item => <li key={item}>{item}</li>)}</ul>
      </div>
    </section>
  )
}
