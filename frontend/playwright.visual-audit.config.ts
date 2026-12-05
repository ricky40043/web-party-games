import { defineConfig } from '@playwright/test'

// 視覺品質量測（見 e2e/visual.audit.ts）。Mac 用 GPU（Metal），量出來的畫面才和實際一致。
export default defineConfig({
  testDir: './e2e',
  testMatch: '*.audit.ts',
  testIgnore: 'new-game.audit.ts',
  timeout: 0,
  workers: 1,
  reporter: 'list',
  outputDir: 'test-results/visual-audit',
  use: {
    baseURL: 'http://127.0.0.1:4177',
    headless: true,
    deviceScaleFactor: 1,
    viewport: { width: 960, height: 540 },
    launchOptions: {
      args:
        process.platform === 'darwin'
          ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
          : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
    },
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4177 --strictPort',
    url: 'http://127.0.0.1:4177/e2e/visual-audit-harness.html',
    timeout: 120000,
    reuseExistingServer: true,
  },
})
