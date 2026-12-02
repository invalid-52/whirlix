import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/browser',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4189/whirlix/',
    reducedMotion: 'reduce',
    channel: process.env.WHIRLIX_BROWSER || undefined,
  },
  webServer: {
    command: 'node tests/browser/serve.mjs',
    url: 'http://127.0.0.1:4189/whirlix/',
  },
})
