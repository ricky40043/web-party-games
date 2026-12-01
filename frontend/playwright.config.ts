import { defineConfig } from '@playwright/test'

// 先 build 並讓後端在 BASE（預設 :8082）提供前端：
//   cd frontend && npm run build && rm -rf ../backend/static && cp -r dist ../backend/static
//   cd ../backend && go run ./cmd
export default defineConfig({
  testDir: './e2e',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE ?? 'http://localhost:8082',
    // 不錄 trace：8 支手機長時間的 trace 會累積到數百 MB，曾經把磁碟塞滿
    trace: 'off',
    actionTimeout: 5_000,
    screenshot: 'only-on-failure',
  },
})
