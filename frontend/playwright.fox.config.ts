import { defineConfig } from '@playwright/test'
export default defineConfig({
 testDir:'./qa/fox',testMatch:'viewer.spec.ts',workers:1,timeout:60000,
 use:{baseURL:'http://127.0.0.1:5179',viewport:{width:390,height:844},hasTouch:true,isMobile:true,browserName:'chromium',launchOptions:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}},
 webServer:{command:'npx vite --host 127.0.0.1 --port 5179 --strictPort',url:'http://127.0.0.1:5179/qa/fox/index.html',reuseExistingServer:false},
 reporter:[['list'],['json',{outputFile:'test-results/fox-report.json'}]]
})
