import { defineConfig } from '@playwright/test'
import scenery from './playwright.scenery.config'
export default defineConfig({
  ...scenery,
  testMatch:'expansion.cover.ts',
  timeout:35*60*1000,
  outputDir:'test-results/expansion-cover-tests',
  use:{...scenery.use,viewport:{width:960,height:540},deviceScaleFactor:1},
})
