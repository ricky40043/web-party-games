import { defineConfig } from '@playwright/test'
import common from './playwright.config'

const metal = process.env.NEW_GAME_GL === 'metal'
export default defineConfig({
  ...common,
  testMatch: 'new-game.audit.ts',
  timeout: 180_000,
  outputDir: 'test-results/new-game',
  use: {
    ...common.use,
    screenshot: 'off',
    launchOptions: {
      args: [
        ...(metal ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
      ],
    },
  },
})
