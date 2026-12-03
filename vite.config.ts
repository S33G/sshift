import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src https://api.github.com; base-uri 'none'; form-action 'none'; object-src 'none'"
export default defineConfig({
  base: process.env.SSHIFT_PAGES_BASE || './',
  plugins: [react(), {
    name: 'sshift-production-csp', apply: 'build',
    transformIndexHtml: {order:'post', handler:html=>html.replace('<meta charset="UTF-8" />', '<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="' + csp + '" />')}
  }]
})
