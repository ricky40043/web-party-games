import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir:'./e2e',
  testMatch:process.env.SCENERY_TEST_MATCH||'expansion.scenery.ts',
  timeout:25*60*1000,
  workers:1,
  reporter:'list',
  outputDir:'test-results/scenery',
  use:{baseURL:'http://127.0.0.1:4175',headless:true,deviceScaleFactor:1,viewport:{width:960,height:540},launchOptions:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']}},
  webServer:{command:'npm run dev -- --host 127.0.0.1 --port 4175 --strictPort',url:'http://127.0.0.1:4175/e2e/scenery-harness.html',timeout:120000,reuseExistingServer:false},
})
