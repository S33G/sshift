import { limitations, rotationWarning } from '../lib/audit'

const settings = 'https://github.com/settings/keys'
const githubDocs = 'https://docs.github.com/en/authentication/'
const generate = 'ssh-keygen -t ed25519 -a 100 -C "github-workstation" -f ~/.ssh/id_ed25519_github_new'
const test = 'ssh -T -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519_github_new git@github.com'
const config = 'Host github.com\n    HostName github.com\n    User git\n    IdentityFile ~/.ssh/id_ed25519_github_new\n    IdentitiesOnly yes'
export function Warning() {
  return <aside className="warning"><strong>Keep your current access until the replacement works.</strong><p>{rotationWarning}</p></aside>
}
export function Guide({ showWarning }: { showWarning: boolean }) {
  return <div className="reading">
    <section id="migration" aria-labelledby="migration-title">
      <h2 id="migration-title">SSH key migration</h2>
      <p>Rotate one device and service at a time. Share only the <code>.pub</code> file and test replacements before removing old keys.</p>
      {showWarning && <Warning/>}
      <div className="steps">
        <details><summary>Identify the old keys</summary><div>
          <p>Compare the fingerprints in <a href={settings}>GitHub’s SSH and GPG key settings</a> with those of the public keys on each device. Windows and WSL can use different SSH key directories.</p>
          <p>Check CI/CD, deploy keys, signing keys and server access separately. Confirm you have a way to recover access before rotating anything.</p>
          <p className="command-label">Linux, macOS and WSL</p>
          <pre><code>{'for key in ~/.ssh/*.pub; do\n  [ -f "$key" ] && ssh-keygen -lf "$key"\ndone'}</code></pre>
          <p className="command-label">PowerShell</p>
          <pre><code>{'Get-ChildItem "$HOME/.ssh" -Filter *.pub |\n  ForEach-Object { ssh-keygen -lf $_.FullName }'}</code></pre>
        </div></details>
        <details><summary>Generate a new key</summary><div>
          <p>Use a new filename on each trusted device and decline any overwrite prompt. Protect the new key with a strong passphrase and use a trusted SSH agent. Keep private keys specific to their device and purpose.</p>
          <pre><code>{generate}</code></pre>
          <p><a href={githubDocs+'connecting-to-github-with-ssh/generating-a-new-ssh-key-and-adding-it-to-the-ssh-agent'}>GitHub’s key generation guide</a></p>
        </div></details>
        <details><summary>Register the new public key</summary><div>
          <ol>
            <li>In <a href={settings}>GitHub key settings</a>, select <strong>New SSH key</strong> and choose <strong>Authentication Key</strong>.</li>
            <li>Name the key and paste the contents of the new <code>.pub</code> file.</li>
            <li>Complete any verification or organisation SSO authorisation. Leave the old key in place until you test the new one.</li>
          </ol>
          <p>Configure SSH commit signing separately.</p>
        </div></details>
        <details><summary>Test the new key</summary><div>
          <p>If SSH asks you to trust an unfamiliar host, check <a href={githubDocs+'keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints'}>GitHub’s host fingerprints</a> before accepting it.</p>
          <pre><code>{test}</code></pre>
          <p>Check that GitHub greets the expected account. The successful test can exit with status 1 because GitHub provides no shell. Test a real repository operation and required organisation access too.</p>
          <p>For one account, merge this entry into your existing <code>~/.ssh/config</code>. Use separate host aliases for multiple accounts and update IDEs and agents as needed.</p>
          <pre><code>{config}</code></pre>
        </div></details>
        <details><summary>Migrate other services</summary><div>
          <p>On servers you administer, add a dedicated replacement alongside the old key using normal authorised access. Keep your existing session open while testing a second session, and ensure console or other recovery access. Back up authorised-key configuration securely; do not replace the whole file or remove server host keys.</p>
          <pre><code>{'ssh-copy-id -i ~/.ssh/id_ed25519_server_new.pub user@server\nssh -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519_server_new user@server'}</code></pre>
        </div></details>
        <details><summary>Retire superseded keys</summary><div>
          <p>Only after testing all repository, server, deployment and signing dependencies should you remove the superseded key. Match the exact fingerprint before removing it. Run the audit again and follow your secure retention policy.</p>
          <p>If you suspect a key is compromised, follow <a href={githubDocs+'keeping-your-account-and-data-secure/revoking-your-credentials'}>GitHub’s revocation guidance</a> and keep the key revoked.</p>
        </div></details>
        <details><summary>Plan for post-quantum SSH</summary><div>
          <p>Run <code>ssh -V</code> and check the release notes for your build. OpenSSH 10.6 enabled the hybrid ML-DSA-44/Ed25519 authentication format. Earlier experimental keys used a different identifier.</p>
          <p className="command-label">Generate a hybrid key on a supported build</p>
          <pre><code>{'ssh-keygen -t mldsa44-ed25519 -a 100 -C "pq-ssh" -f ~/.ssh/id_mldsa44_ed25519_new'}</code></pre>
          <p>Check client, server and service support, and retain a tested compatible alternative. Do not assume GitHub accepts hybrid keys. On servers you administer, inspect <code>ssh -v user@server</code> for a hybrid key exchange such as <code>mlkem768x25519-sha256</code>. That protects session establishment, not the conventional key that authenticates you.</p>
        </div></details>
      </div>
    </section>
    <section id="context" aria-labelledby="context-title">
      <h2 id="context-title">About the audit</h2>
      <details>
        <summary>Scope, limitations and sources</summary>
        <p><strong>Reviewed 3 December 2026.</strong> Reports about an alleged RSA-2048 break are not public proof of a practical break. Separately, on 1 December the UK NCSC said recent theoretical lattice research did not pose a practical threat to standardised ML-KEM or ML-DSA. A capable quantum computer would threaten RSA and conventional elliptic-curve authentication; Ed25519 is a classical replacement, not a post-quantum one.</p>
        <p>GitHub’s September 2026 changelog scheduled a 3072-bit minimum for new RSA uploads from 14 October 2026 and full SHA-1 RSA signature retirement for 13 January 2027. Those dates describe the published schedule, not a live test. OpenSSH’s hybrid key exchange and hybrid authentication are distinct capabilities; neither alone establishes GitHub service compatibility.</p>
        <ul>{limitations.map(item => <li key={item}>{item}</li>)}</ul>
        <ul className="sources">
          <li><a href="https://www.ncsc.gov.uk/news/ncsc-statement-on-recent-post-quantum-cryptography-research">NCSC statement</a></li>
          <li><a href="https://malaysia.news.yahoo.com/german-cybersecurity-agency-examines-claim-144703637.html">Reuters reporting (30 November)</a></li>
          <li><a href="https://github.blog/changelog/2026-09-22-security-improvements-for-ssh/">GitHub changelog</a></li>
          <li><a href="https://www.openssh.org/pq.html">OpenSSH post-quantum guidance</a></li>
          <li><a href="https://www.openssh.org/releasenotes.html">OpenSSH release notes</a></li>
        </ul>
      </details>
    </section>
  </div>
}
