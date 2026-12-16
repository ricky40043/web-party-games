import {defineConfig} from '@playwright/test'
export default defineConfig({
 testDir:'./e2e',testMatch:'snowcraft-299.spec.ts',timeout:90000,workers:1,
 outputDir:'test-results/snowcraft-299',
 use:{baseURL:'http://127.0.0.1:4173',browserName:'chromium',launchOptions:{args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']},viewport:{width:1920,height:1080},trace:'retain-on-failure'},
 webServer:{command:'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',url:'http://127.0.0.1:4173',timeout:60000},
})
