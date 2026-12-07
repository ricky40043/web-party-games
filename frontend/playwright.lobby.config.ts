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
    // 這組全是 3D 頁面、CI 用 SwiftShader 軟體繪圖，主執行緒常卡數秒；點擊、輸入不能用預設 5 秒
    actionTimeout:20000,
    launchOptions:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']},
  },
})
