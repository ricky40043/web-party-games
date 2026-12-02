/// <reference types="vitest" />
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

export default defineConfig({
  plugins: [vue()],
  // 封面／預覽等靜態檔網址帶版本號，部署後 CDN 不會給舊檔
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      // 112 款目錄只有一份，前後端共用（Docker 前端階段會一起複製這個檔案）
      '@catalog': resolve(__dirname, '../backend/internal/catalog'),
    },
  },
  server: {
    port: 3355,
    host: true, // 同網段手機可以連進來測
    fs: { allow: ['..'] },
    proxy: {
      '/api': { target: 'http://localhost:8082', changeOrigin: true },
      '/ws': { target: 'ws://localhost:8082', ws: true, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    rollupOptions: { output: { manualChunks: { vendor: ['vue', 'vue-router', 'pinia'] } } },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.ts'],
  },
})
