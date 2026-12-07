import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  testMatch: /home-intro(?:-quality|-static)?\.spec\.ts$/,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 2,
  use: { baseURL: 'http://127.0.0.1:8082', channel: 'chrome', trace: 'retain-on-failure' },
  webServer: {
    command: 'cd ../backend && PORT=8082 go run ./cmd',
    url: 'http://127.0.0.1:8082',
    timeout: 60_000,
  },
})
