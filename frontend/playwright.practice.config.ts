import {defineConfig} from '@playwright/test'
import scenery from './playwright.scenery.config'
export default defineConfig({
 ...scenery,
 testMatch:'*.practice.ts',
 timeout:120000,
 outputDir:'test-results/local-practice',
 use:{...scenery.use,viewport:{width:390,height:844},hasTouch:true,isMobile:true},
})
