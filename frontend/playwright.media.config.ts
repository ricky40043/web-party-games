import { defineConfig } from '@playwright/test'

const gl = process.env.MEDIA_GL ?? (process.platform === 'darwin' ? 'metal' : 'hardware')
if (!['metal', 'hardware'].includes(gl)) throw new Error('正式素材必須使用硬體 GPU')

export default defineConfig({
  testDir: './e2e/media',
  testMatch: '*.media.ts',
  globalSetup: './e2e/media/setup.ts',
  timeout: 240_000,
  workers: 1,
  retries: 0,
  outputDir: process.env.WPG_MEDIA_TEST_RESULTS ?? './test-results',
  reporter: process.env.WPG_MEDIA_PROGRESS === '1' ? [['list'], ['./e2e/media/progress.ts']] : [['list']],
  use: {
    baseURL: process.env.BASE ?? 'http://localhost:8082',
    channel: 'chromium',
    headless: process.env.MEDIA_HEADED !== '1',
    trace: 'off',
    actionTimeout: 8_000,
    launchOptions: {
      args: [
        ...(gl === 'metal' ? ['--use-angle=metal'] : []),
        ...(gl === 'hardware' && process.platform === 'linux' && process.env.MEDIA_ANGLE === 'vulkan'
          ? ['--use-angle=vulkan', '--enable-features=Vulkan'] : []),
        '--enable-gpu',
        '--ignore-gpu-blocklist',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
      ],
    },
  },
})
