import type { PublicKey } from '../types'

const origin = 'https://api.github.com'
const perPage = 100
export const MAX_PAGES = 5
const MAX_BYTES = 3_000_000
const userPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i
export const validUsername = (s: string) => s.length <= 39 && userPattern.test(s)
const endpoint = (user: string) => '/users/' + encodeURIComponent(user) + '/keys'

export function nextPage(link: string | null, user: string, current: number): string | null {
  if (!link) return null
  const next = link.split(',').filter(s => /;\s*rel\s*=\s*(?:"next"|next)(?=\s*;|\s*$)/i.test(s))
  if (!next.length) return null
  const match = /^\s*<([^>]+)>/.exec(next[0])
  if (next.length !== 1 || !match) throw new Error('GitHub returned an invalid pagination link.')
  const url = new URL(match[1])
  const page = String(current + 1)
  if (url.origin !== origin || url.username || url.password || url.hash ||
      url.pathname.toLowerCase() !== endpoint(user).toLowerCase() ||
      url.searchParams.size !== 2 || url.searchParams.get('page') !== page || url.searchParams.get('per_page') !== String(perPage))
    throw new Error('GitHub returned an unexpected pagination link.')
  return origin + endpoint(user) + '?per_page=100&page=' + page
}

async function readPage(response: Response): Promise<PublicKey[]> {
  if (!response.body || Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error('GitHub returned an invalid or oversized response.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', {fatal: true})
  let bytes = 0, json = ''
  try {
    for (;;) {
      const {done, value} = await reader.read()
      if (done) break
      bytes += value.length
      if (bytes > MAX_BYTES) throw new Error('GitHub returned an oversized response.')
      json += decoder.decode(value, {stream: true})
    }
    json += decoder.decode()
  } catch (e) {
    void reader.cancel().catch(() => {})
    throw e
  } finally { reader.releaseLock() }
  let data: unknown
  try { data = JSON.parse(json) } catch { throw new Error('GitHub did not return a valid key list.') }
  if (!Array.isArray(data) || data.length > perPage) throw new Error('GitHub returned an invalid key list.')
  return data.map(item => {
    if (!item || !Number.isSafeInteger(item.id) || item.id <= 0 || typeof item.key !== 'string')
      throw new Error('GitHub returned an invalid key entry.')
    return {id: item.id, key: item.key}
  })
}
function httpError(response: Response) {
  if (response.status === 404) return 'GitHub account not found. Check the username and try again.'
  if (response.status === 403 || response.status === 429) {
    const retry = response.headers.get('retry-after')
    const reset = response.headers.get('x-ratelimit-reset')
    const retryDate = retry ? (/^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry)) : NaN
    const when = Number.isFinite(retryDate) ? retryDate : reset && /^\d+$/.test(reset) ? Number(reset) * 1000 : NaN
    const date = new Date(when)
    const wait = Number.isFinite(date.getTime()) && when > Date.now() ? ' Try again after ' + date.toLocaleTimeString() + '.' : ' Wait a while and try again.'
    return 'GitHub rate-limited or denied this request.' + wait
  }
  return 'GitHub returned HTTP ' + response.status + '. Try again later.'
}

export async function fetchKeys(user: string, cancellation: AbortSignal, options: {timeoutMs?: number; request?: typeof fetch} = {}) {
  if (!validUsername(user)) throw new Error('Enter a valid GitHub username.')
  const timeout = AbortSignal.timeout(options.timeoutMs ?? 15_000)
  const signal = AbortSignal.any([cancellation, timeout])
  const request = options.request ?? fetch
  const keys: PublicKey[] = []
  const seen = new Set<number>()
  let url = origin + endpoint(user) + '?per_page=100'
  for (let page = 1; page <= MAX_PAGES; page++) {
    try {
      signal.throwIfAborted()
      const response = await request(url, {signal, headers:{Accept:'application/vnd.github+json'}, credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', cache:'no-store'})
      if (!response.ok) {
        void response.body?.cancel().catch(() => {})
        throw new Error(httpError(response))
      }
      const records = await readPage(response)
      signal.throwIfAborted()
      if (records.some(record => seen.has(record.id) || (seen.add(record.id), false)))
        throw new Error('GitHub returned duplicate entries while listing keys.')
      keys.push(...records)
      const link = response.headers.get('link')
      const next = nextPage(link, user, page)
      if (!next) {
        if (!link && records.length === perPage) {
          if (page === MAX_PAGES) return {keys, partialReason: 'Reached the five-page request limit without confirming the end of the list.'}
          url = origin + endpoint(user) + '?per_page=100&page=' + (page + 1)
          continue
        }
        return {keys}
      }
      if (page === MAX_PAGES) return {keys, partialReason: 'Reached the five-page request limit; more keys were available.'}
      url = next
    } catch (error) {
      cancellation.throwIfAborted()
      const message = timeout.aborted ? 'The GitHub request timed out.' : error instanceof TypeError
        ? 'Could not reach the GitHub API. Check your connection and try again.' : error instanceof Error ? error.message : 'Could not read the GitHub response.'
      if (page > 1) return {keys, partialReason: message}
      throw new Error(message)
    }
  }
  return {keys}
}
