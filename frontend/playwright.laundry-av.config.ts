import {defineConfig} from '@playwright/test'
export default defineConfig({
 testDir:'./e2e',testMatch:'laundry-av.spec.ts',timeout:180000,workers:1,
 outputDir:'test-results/laundry-av-run',
 use:{baseURL:'http://127.0.0.1:4173',browserName:'chromium',headless:false,viewport:null,launchOptions:{ignoreDefaultArgs:['--mute-audio'],args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--kiosk','--window-size=1600,900','--window-position=0,0']}},
 webServer:{command:'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',url:'http://127.0.0.1:4173',timeout:60000},
})
