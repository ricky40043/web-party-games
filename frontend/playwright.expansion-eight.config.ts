import { defineConfig } from '@playwright/test'
import scenery from './playwright.scenery.config'
export default defineConfig({
 ...scenery,
 testMatch:'expansion-eight.cover.ts',
 timeout:35*60*1000,
 outputDir:'test-results/expansion-eight-tests',
 use:{...scenery.use,viewport:{width:960,height:540},deviceScaleFactor:1},
})
