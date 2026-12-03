import { defineConfig } from '@playwright/test'

/**
 * 從實際遊戲畫面擷取封面與玩法動畫（不是測試，是產生素材）：
 *   npm run build && 讓後端提供前端，然後
 *   npm run media                      # 擷取所有「已改成 3D、還沒有素材」的遊戲
 *   GAMES=001-mash-sprint npm run media # 只擷取指定的
 *   FORCE=1 npm run media              # 所有 3D 遊戲重新錄製
 *   MEDIA_RANGE=83-112 FORCE=1 npm run media # 指定範圍
 * 需要系統 ffmpeg（支援 libvpx-vp9），Linux/macOS 通用。
 * 擷取完會自動重新產生 src/gameMedia.json。
 */
export default defineConfig({
  testDir: './e2e/media',
  testMatch: '*.media.ts',
  timeout: 240_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE ?? 'http://localhost:8082',
    trace: 'off',
    actionTimeout: 8_000,
    // Mac 上用 GPU（Metal）算圖，錄出來的動畫比較順；其他平台或 MEDIA_GL=swiftshader 用軟體算圖
    launchOptions: {
      args:
        (process.env.MEDIA_GL ?? (process.platform === 'darwin' ? 'metal' : 'swiftshader')) === 'metal'
          ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
          : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    },
  },
})
