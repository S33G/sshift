import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Guide } from './components/Guide'
import { Report } from './components/Report'
import { makeReport } from './lib/audit'
import { fetchKeys, validUsername } from './lib/github'
import { PrivateKeyInputError, readPastedKeys } from './lib/pasted'
import fixture from './fixtures/public-keys.json'
import type { AuditReport } from './types'

type AuditSource = 'github' | 'pasted' | 'example'
const auditTabs = [
  { id: 'github', label: 'GitHub username' },
  { id: 'pasted', label: 'Paste keys' },
] as const
type AuditTab = (typeof auditTabs)[number]['id']
type View =
  | {state: 'idle' | 'cancelled'}
  | {state: 'loading'; source: AuditSource}
  | {state: 'error'; message: string}
  | {state: 'ready'; report: AuditReport; demo: boolean}
function initialUsername() {
  const user = new URLSearchParams(location.search).get('user') ?? ''
  return validUsername(user) ? user : ''
}
export function App() {
  const [username, setUsername] = useState(initialUsername)
  const [auditTab, setAuditTab] = useState<AuditTab>('github')
  const [theme, setTheme] = useState<'dark'|'light'>(() => matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
  const [view, setView] = useState<View>({state:'idle'})
  const [copied, setCopied] = useState('')
  const [feedback, setFeedback] = useState('')
  const active = useRef<AbortController | null>(null)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const input = useRef<HTMLInputElement>(null)
  const pastedInput = useRef<HTMLTextAreaElement>(null)
  const focusReport = useRef(false)
  useEffect(()=>{document.documentElement.dataset.theme = theme},[theme])
  useEffect(()=>()=>{active.current?.abort(); clearTimeout(copyTimer.current)},[])
  useEffect(()=>{
    if (view.state === 'ready' && focusReport.current) {
      focusReport.current = false
      document.getElementById('report-title')?.focus()
    }
  },[view])
  async function run(source: AuditSource) {
    const user = username.trim()
    if (source === 'github' && !validUsername(user)) {
      active.current?.abort()
      active.current = null
      setView({state:'error',message:'Enter a GitHub username: 1–39 letters or numbers, with single hyphens between them.'})
      input.current?.focus()
      return
    }
    active.current?.abort()
    const run = new AbortController()
    active.current = run
    setCopied('')
    setFeedback('')
    focusReport.current = true
    setView({state:'loading', source})
    try {
      if (!crypto.subtle) throw new Error('Fingerprinting requires a secure page. Open SSHift over HTTPS or localhost.')
      let report: AuditReport
      if (source === 'github') {
        const result = await fetchKeys(user, run.signal)
        report = await makeReport(user, result.keys, result.partialReason)
      } else if (source === 'pasted') {
        report = await makeReport(null, readPastedKeys(pastedInput.current?.value ?? ''))
      } else {
        report = await makeReport('example', fixture.slice(0, 4))
      }
      if (active.current !== run) return
      if (source === 'github') {
        const url = new URL(window.location.href)
        url.searchParams.set('user', user)
        history.replaceState(null, '', url)
      }
      setView({state:'ready',report,demo: source === 'example'})
    } catch (error) {
      if (active.current !== run) return
      if (source === 'pasted') {
        if (error instanceof PrivateKeyInputError && pastedInput.current) pastedInput.current.value = ''
        pastedInput.current?.focus()
      }
      setView({state:'error',message:error instanceof Error ? error.message : 'Unable to complete this audit.'})
    } finally { if (active.current === run) active.current = null }
  }
  function cancel() {
    active.current?.abort()
    active.current = null
    setView({state:'cancelled'})
    input.current?.focus()
  }
  async function copy(value: string, id: string) {
    clearTimeout(copyTimer.current)
    try {
      await navigator.clipboard.writeText(value)
      setCopied(id)
      setFeedback(id === 'share' ? 'Audit link copied.' : 'Fingerprint copied.')
    } catch { setFeedback('Clipboard access is unavailable. Select and copy the visible text or address manually.'); setCopied('') }
    copyTimer.current = setTimeout(()=>{setCopied('');setFeedback('')},3700)
  }
  function submit(event: FormEvent, source: AuditSource) {
    event.preventDefault()
    void run(source)
  }
  function selectTab(tab: AuditTab) {
    if (tab === auditTab) return
    focusReport.current = false
    setAuditTab(tab)
    setView(current => current.state === 'error' || current.state === 'cancelled' ? {state: 'idle'} : current)
  }
  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    let tab: AuditTab
    switch (event.key) {
      case 'Home': tab = 'github'; break
      case 'End': tab = 'pasted'; break
      case 'ArrowLeft':
      case 'ArrowRight': tab = auditTab === 'github' ? 'pasted' : 'github'; break
      default: return
    }
    event.preventDefault()
    selectTab(tab)
    document.getElementById('tab-' + tab)?.focus()
  }
  const loadingGitHub = view.state === 'loading' && view.source === 'github'
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <header className="site-header">
      <h1><a href="#audit">SSHift</a></h1>
      <nav aria-label="Main">
        <a href="#migration">Migration</a>
        <a href="#context">About</a>
        <button className="text-button" type="button" onClick={()=>setTheme(theme==='dark'?'light':'dark')}
          aria-label={'Switch to '+(theme==='dark'?'light':'dark')+' theme'}>{theme==='dark' ? 'Light' : 'Dark'}</button>
      </nav>
    </header>
    <main id="main">
      <section aria-labelledby="intro-title" className="intro">
        <h2 id="intro-title">Why audit your SSH keys?</h2>
        <p>Old SSH keys can stay registered long after you replace a device or switch to a newer key. SSHift shows each key’s algorithm, size and fingerprint so you can match it to your records and prioritise what to rotate.</p>
        <p>Look up a GitHub account or paste public keys from your own inventory. Use the fingerprints to match keys before making changes.</p>
      </section>
      <section id="audit" className="audit-input" aria-label="SSH key audit">
        <div className="audit-tabs" role="tablist" aria-label="Key source">
          {auditTabs.map(({id, label}) => (
            <button key={id} type="button" id={'tab-' + id} role="tab" aria-controls={'panel-' + id}
              aria-selected={auditTab === id} tabIndex={auditTab === id ? 0 : -1}
              onClick={() => selectTab(id)} onKeyDown={handleTabKey}>{label}</button>
          ))}
        </div>
        <div role="tabpanel" id="panel-github" aria-labelledby="tab-github" hidden={auditTab !== 'github'}>
          <form className="search" onSubmit={event => submit(event, 'github')} noValidate>
            <label htmlFor="username">GitHub username</label>
            <div className="search-row">
              <input ref={input} id="username" name="username" placeholder="octocat" value={username}
                autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" maxLength={80}
                aria-describedby="search-help" onChange={e=>setUsername(e.target.value)}/>
              <button type="submit">{loadingGitHub ? 'Run new audit' : 'Audit keys'}</button>
              {loadingGitHub && <button type="button" onClick={cancel}>Cancel</button>}
            </div>
            <p id="search-help" className="muted">SSHift fetches public keys from GitHub and analyses them in your browser.</p>
          </form>
        </div>
        <div role="tabpanel" id="panel-pasted" aria-labelledby="tab-pasted" hidden={auditTab !== 'pasted'}>
          <form className="search" onSubmit={event => submit(event, 'pasted')}>
            <label htmlFor="pasted-keys">OpenSSH public keys</label>
            <p id="paste-help" className="muted">Paste one public key per line from <code>.pub</code> files. This audit runs entirely in your browser.</p>
            <textarea ref={pastedInput} id="pasted-keys" rows={4} aria-describedby="paste-help"
              autoCapitalize="none" autoComplete="off" spellCheck={false}/>
            <div className="search-row">
              <button type="submit">Analyse pasted keys</button>
              <button type="reset">Clear input</button>
            </div>
          </form>
        </div>
        <button className="text-button example" type="button" onClick={()=>void run('example')}>View an example report</button>
      </section>
      <div className="result-state" aria-live="polite">
        {view.state==='loading' && <p className="notice">{loadingGitHub ? 'Fetching GitHub public keys…' : 'Analysing public keys…'}</p>}
        {view.state==='cancelled' && <p className="notice">Audit cancelled.</p>}
      </div>
      {view.state==='error' && <p className="notice error" role="alert">{view.message}</p>}
      {view.state==='ready' && <Report report={view.report} demo={view.demo} copied={copied} copy={(value,id)=>void copy(value,id)}/>}
      <div className="feedback" role="status">{feedback}</div>
      <Guide showWarning={view.state !== 'ready'}/>
    </main>
  </>
}
