import { defineConfig } from '@playwright/test'
import mediaConfig from './playwright.media.config'

// 驗收與素材錄製分開：npm run media 不會執行 FPS 測試。
export default defineConfig({
  ...mediaConfig,
  testMatch: '*.verify.ts',
  globalSetup: undefined,
  timeout: 120_000,
  use: {
    ...mediaConfig.use,
    baseURL: process.env.BASE ?? 'http://localhost:8093',
  },
})
