import {defineConfig} from '@playwright/test'
export default defineConfig({
 testDir:'./e2e',testMatch:'laundry-room.spec.ts',timeout:240000,workers:1,expect:{timeout:30000},
 outputDir:'test-results/laundry-room',
 use:{baseURL:'http://127.0.0.1:8082',browserName:'chromium',launchOptions:{args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']},trace:'retain-on-failure'},
})
