import { defineConfig, devices } from '@playwright/test'
const port = Number(process.env.PW_PORT || 4173)
const baseURL = `http://127.0.0.1:${port}`
export default defineConfig({
  testDir:'./e2e',
  use:{...devices['Desktop Chrome'],channel:process.env.PW_CHANNEL || undefined,baseURL},
  workers:2,
  webServer:{command:`npm run preview -- --port ${port} --strictPort`,url:baseURL,reuseExistingServer:false}
})
