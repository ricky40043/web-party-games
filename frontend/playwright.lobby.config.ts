import { defineConfig } from '@playwright/test'
import config from './playwright.config'
export default defineConfig({
  ...config,
  testMatch:['interactive-lobby.spec.ts','character-selection.spec.ts','full-character-library.spec.ts'],
  workers:1,
  timeout:150000,
  use:{
    ...config.use,
    baseURL:process.env.BASE??'http://127.0.0.1:8082',
    launchOptions:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']},
  },
})
