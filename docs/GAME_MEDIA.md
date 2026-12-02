# 遊戲封面與玩法動畫

選遊戲畫面（主持人大廳 →「打開遊戲選單」）與每款開始前的說明畫面，會顯示每款的**封面**和**玩法動畫**。

- 封面：`frontend/public/media/covers/<gameId>.jpg`（640×360）
- 玩法動畫：`frontend/public/media/previews/<gameId>.webm`（640×360、6 秒、VP9、無聲、循環播放）
- 清單：`frontend/src/gameMedia.json`（`node scripts/gen-game-media.mjs` 產生；記錄縮圖 emoji、是否已改 3D、有沒有封面／動畫）

沒有封面的遊戲會用「分類配色＋縮圖 emoji」自動產生一張立體封面，動畫則播封面浮動＋手機操作示意。

## 素材從哪來

**直接從實際遊戲畫面錄**：開一個房間、4 個機器人玩家，每款倒數後等 2.5 秒，錄 6 秒畫面，取其中一格當封面，再用主持人的「⏭ 下一款」跳過。

```bash
cd frontend && npm run build && rm -rf ../backend/static && cp -r dist ../backend/static
cd ../backend && go run ./cmd &          # 或 PORT=xxxx
cd ../frontend
npm run media                             # 只拍「已改成 3D、還沒有素材」的遊戲
GAMES=014-pancake-flip,015-rowing-race npm run media   # 指定幾款（例如剛改完 3D 的）
FORCE=1 npm run media                     # 3D 遊戲全部重拍
```

- **只拍已改成 3D 的遊戲**（資料夾裡有 import `three` 或 `sdk/three`）。還沒改的遊戲畫面之後會換，先不拍。
- **給負責 3D 改版的 AI：每改完一批，跑一次 `GAMES=<這批> npm run media`，連同 `public/media` 與 `src/gameMedia.json` 一起 commit。**
- Mac 上用 GPU（Metal）算圖，6 秒約 350 格，動畫很順；其他平台自動改用 SwiftShader（約 5 格／秒，會偏卡）。可用 `MEDIA_GL=swiftshader` 強制。
- 編碼用 Playwright 內建的 ffmpeg（`~/Library/Caches/ms-playwright/ffmpeg-*`），不必另外安裝；可用 `FFMPEG=` 指定其他 ffmpeg。
- 封面縮圖用 macOS 內建的 `sips`。
