# 3D 玩法影片

- GamePreview 在選遊戲及賽前說明頁播放真實錄影。只有 WebGL 擷取證明存在且完整時標示「實際 3D 玩法示範」；既有影片為待更新，沒有影片只顯示封面與缺少狀態。
- 目前 001–112 全部有 Three.js 場景（059–082 已於 2026-12-03 改成 3D）。`public/media` 裡 001–082 的封面與影片是舊版擷取流程（GPU 實錄、沒有擷取證明 JSON），因此標示「待更新」；用本流程重錄後才會標成「實際 3D 玩法示範」。
- 每款獨立房間、四名既有 Bot；一般擷取最多 10 秒，047/105/109 依實際關卡各擷取一段。未到達必要關卡即報錯，不把不完整錄影標記完成。
- 需 WebGL canvas 可見、有足夠不同畫格；產出 960×540 WebM（VP9）與 JPG、JSON 擷取證明。此檢查不等於人工視覺或玩法驗收。
- Linux/macOS 皆使用系統 FFmpeg（libvpx-vp9），不再使用 sips。
- 本機：先 build frontend 並由 backend :8082 提供，安裝 Chromium 與 ffmpeg，cd frontend 後執行 npm run media。
- FORCE=1 npm run media 重錄所有 3D；GAMES=083-team-paddle,047-stroop-color npm run media 指定遊戲；MEDIA_RANGE=83-112 FORCE=1 npm run media 指定範圍。
- GitHub Actions「3D gameplay preview recordings」分批錄製，成功素材保存為 artifacts，另建立 media/3d-previews-<run>-<attempt> 審查分支。不直接改 main。失敗批次看個別測試與 logs，重錄後合併素材分支。已包含 P2 範圍。封面擷取獨立於影片驗證；即使影片錄製失敗也會保留實際 WebGL 封面。僅擷取封面可加 `COVER_ONLY=1`。

## 八人畫面與效能驗收（081、076、014）

驗收工具與素材錄製分開執行；截圖及 JSON 預設存於 `/tmp/party-3d-verification/`，不要提交產物。

先在要驗證的版本建置並啟動本機後端（8093），在另一個終端執行：

```bash
cd frontend
BASE=http://localhost:8093 MEDIA_GL=metal VERIFY_TAG=after npm run verify:3d
```

比較 076 修改前後效能時，使用同一台 Mac、相同視窗大小、八人、相同 GPU 設定，先後讓後端提供修改前及修改後的建置，分別執行：

```bash
BASE=http://localhost:8093 MEDIA_GL=metal VERIFY_ONLY=076 VERIFY_TAG=before npm run verify:3d
BASE=http://localhost:8093 MEDIA_GL=metal VERIFY_ONLY=076 VERIFY_TAG=after npm run verify:3d
```

工具拒絕 SwiftShader 等軟體渲染或無法確認 GPU 的環境。FPS 為前景主畫面 requestAnimationFrame 頻率，三次各六秒取中位數；非錄影幀數，也不代表必然等同 GPU 完成繪製的幀率。081 的倒數、3 秒與 10 秒截圖，以及 014 的 HUD 截圖仍須人工檢查。

確認驗收後重錄：

```bash
BASE=http://localhost:8093 MEDIA_GL=metal PLAYERS=8 FORCE=1 GAMES=014-pancake-flip,076-ice-skate-coins,081-light-wave npm run media
```
