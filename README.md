# SSHift

SSHift is a static, single-account inventory of public GitHub SSH **authentication** keys. It calculates OpenSSH-compatible SHA-256 fingerprints, explains migration priorities, and exports a timestamped report. It never accepts private keys or tokens, attempts SSH connections, or changes credentials.

## Run locally

Requires Node.js 22.12+ (or a newer supported LTS).

```sh
npm ci
npm run dev
```

Open the localhost URL Vite prints. Enter a GitHub username and select **Audit keys**. **View an example report** works without contacting GitHub. A URL such as `/?user=octocat` prefills the input but does not run an audit.

To audit a local inventory, select **Paste keys** and enter up to 500 OpenSSH public-key lines. Blank lines and lines beginning with `#` are skipped. The report uses the original line numbers, and exported reports omit the raw keys and their comments.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright runs against the production build with mocked GitHub responses. Set `PW_CHANNEL=msedge` to use an installed Microsoft Edge instead of Playwright Chromium. Public test keys in `src/fixtures/public-keys.json` were generated with OpenSSH and their expected outputs were recorded with `ssh-keygen -lf`. Their private counterparts were discarded. The hardware and hybrid tests use synthetic wire records, not live hardware or authentication.

## Static deployment

- **Cloudflare Pages:** configure `npm run build` and the `dist` output directory. The built site includes `_headers` for CSP, framing protection, and permissions policy.
- **GitHub Pages:** enable **GitHub Actions** as the Pages source and manually run **Deploy SSHift**. Vite emits relative paths for project Pages, and the production HTML embeds a restrictive CSP. GitHub Pages does not consume `_headers`; use a host supporting custom HTTP response headers if framing protection or the rest of that header file is required.
- Use HTTPS outside localhost. Web Crypto needs a secure context; clipboard availability varies by browser. No server secrets or environment variables are needed.

## Data and limits

The app makes unauthenticated GitHub REST requests only when the user submits the GitHub form. Both GitHub responses and pasted public keys are processed in memory. There is no backend, telemetry, remote font, or persistent application storage. Browser history and copied share links can contain the GitHub username. Clicking a reference opens the linked site.

The client fetches at most five sequential pages, with a 15-second total fetch budget and bounded response and key sizes. Additional-page failures or an unconfirmed page limit produce a labelled partial report. GitHub can rate-limit requests; the app does not retry automatically. Counts and percentages describe the observed inventory, not account security. Unknown and malformed entries are excluded from confirmed algorithm metrics. Signing keys, deploy keys, GPG keys, organisation-wide inventories and server host keys are out of scope.

## Update the security policy

1. Verify upstream release notes and GitHub’s published behaviour. Distinguish announcements, rollout schedules, and tested service support.
2. Edit `src/policies/security-policy.json`: keep rule IDs stable where possible, bump the version and effective date, and update the affected rationale, recommendations and source URLs.
3. Update boundary and export tests, and update the dated context in `src/components/Guide.tsx` if claims changed. Run all checks before deploying. Do not treat a format signal as evidence of compromise or proven private-key protection.

MIT licensed.
