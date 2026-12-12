import {defineConfig} from '@playwright/test'
export default defineConfig({
 testDir:'./e2e',testMatch:'star-voyage.spec.ts',timeout:60000,workers:1,
 outputDir:'test-results/star-voyage',
 use:{baseURL:'http://127.0.0.1:4173',browserName:'chromium',launchOptions:{args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']},viewport:{width:390,height:844},hasTouch:true,isMobile:true,trace:'retain-on-failure'},
 webServer:{command:'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',url:'http://127.0.0.1:4173',timeout:60000},
})
