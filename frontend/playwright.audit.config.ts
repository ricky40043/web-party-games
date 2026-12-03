import { defineConfig } from '@playwright/test'
import mediaConfig from './playwright.media.config'

export default defineConfig({
  ...mediaConfig,
  testDir: './e2e/audit',
  testMatch: '*.audit.ts',
  fullyParallel: true,
  workers: 1,
  timeout: 300_000,
  expect: { timeout: 15_000 },
  outputDir: 'audit-results/playwright',
  reporter: [['list'], ['json', { outputFile: 'audit-results/report.json' }]],
  use: { ...mediaConfig.use, screenshot: 'only-on-failure' },
})
