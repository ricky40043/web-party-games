# 3D 玩法影片

選遊戲頁只在開啟單款詳細資料時載入影片。詳細資料及開場說明優先播放 H.264 MP4，若讀取或解碼失敗則試播 WebM。可見的影片會自動靜音循環播放，維持 16:9 並保留手機操作示意。切換遊戲、離開說明或將分頁移至背景時會暫停並釋放舊來源。

`frontend/public/media` 裡的 JPG、影片與品質紀錄由錄製工具產生。`frontend/src/gameMedia.json` 由 `node scripts/gen-game-media.mjs` 依檔案與紀錄更新。新版素材通過自動驗收後顯示「實際 3D 玩法示範」，既有版顯示「實際遊戲預覽・待更新」。

## 本機錄製

使用能啟動硬體 GPU 的 Mac、Playwright Chromium、Go 及支援 libx264 和 libvpx-vp9 的 FFmpeg。若 8093 已有服務，選用其他可用連接埠。

```bash
cd frontend
npm ci
npx playwright install chromium
npm run build
cd ..

media_run_dir=$(mktemp -d)
(cd backend && go build -o "$media_run_dir/party" ./cmd)
ln -s "$PWD/frontend/dist" "$media_run_dir/static"
(cd "$media_run_dir" && PORT=8093 FRONTEND_URL=http://localhost:8093 ./party)
```

另開終端，從 `frontend` 執行。錄製工具先驗證 Metal renderer。開始每款遊戲後也會檢查實際遊戲畫布的 WebGL renderer。偵測到軟體渲染或無法確認時會拒絕產出正式素材。設定 `MEDIA_HEADED=1` 可以用可見視窗驗證瀏覽器呈現。

```bash
export BASE=http://localhost:8093 MEDIA_GL=metal
export MEDIA_SOURCE_SHA="$(git rev-parse HEAD)" # 必須與提供的 build 版本一致
GAMES=099,105,109 npm run media
```

確認三款優先影片及實拍封面後，依序執行其餘四批。第一輪完成後可以針對該批失敗的遊戲重試。每款各自獨立開房與關閉房間，一款失敗會繼續錄製下一款。

```bash
for range in 1-36 37-58 59-82 83-112; do
  MEDIA_RANGE="$range" npm run media || MEDIA_RANGE="$range" MEDIA_MODE=failed npm run media
done
node ../scripts/gen-game-media.mjs
node ../scripts/report-game-media.mjs --require-complete
```

- `GAMES=047`、`GAMES=047-stroop-color,105,109` 或 `MEDIA_RANGE=37-58`，可指定單款、多款及範圍。
- 預設 `MEDIA_MODE=resume`，跳過同版本或玩法來源相同且已取得新版驗收的素材。
- `FORCE=1` 強制重錄。`MEDIA_MODE=missing` 補齊缺少的封面或兩種影片格式皆無的遊戲。`MEDIA_MODE=failed` 重試留下失敗紀錄的遊戲。
- `PLAYERS=4` 為一般設定，可改用 `PLAYERS=8`。076 固定由八名 Bot 遊玩。
- `MEDIA_OUTPUT_DIR` 可將候選素材及紀錄放在獨立路徑。`COVER_ONLY=1` 可只錄製實拍封面。

## 擷取與驗收

- CDP Screencast 擷取整個 960 × 540 的主持人舞台，包含遊戲 3D 場景與 2D HUD。錄製時隱藏主持人工具列，維持分頁前景。Bot 從手機控制器送出正常 WebSocket 操作。
- 以 CDP 來源時間戳找出離 30 FPS 輸出採樣點最近的原始畫格。逐片段驗證有效來源 FPS ≥ 27、動態重複率 ≤ 10%，以及沒有超過 150 毫秒的來源間隔或動態停格。只對含刻意靜止提示的遊戲，在 compositor 仍持續供應畫格時排除靜止時段。
- 047 錄製兩種答題模式及 4 秒答題設定。064 涵蓋單臂及雙臂。069 錄製游泳、騎車、跑步。093–100 示範角色輪替。105 錄製三段攻城，109 錄製反應、記憶、估算。110 錄製搬運與洪水預警後的救援。112 錄製三種路況及交棒。063 太早淘汰時接錄一局正式重賽。必要時會剪接各階段片段，長度可超過 15 秒。
- FFprobe 檢查成品編碼、解析度、像素格式、畫格數、幀率、長度及聲音軌。FFmpeg 解碼檢查黑畫面。MP4 採用 H.264、`yuv420p` 和 fast start。WebM 使用 VP9。同時記錄有效畫格、停格、Bot 輸入、必要階段、Git SHA、大小及影片內容雜湊。
- JPG 取自遊玩中的代表性片段並獨立驗證。失敗會記錄至 `<遊戲 ID>.attempt.json`，保留既有的有效影片和驗收紀錄。成功重試後由新紀錄取代失敗紀錄。
- 自動驗收之後仍需以影片與封面確認角色、道具、HUD、操作及關卡畫面。需要分享逐款清單時執行 `node scripts/report-game-media.mjs`。

## 播放診斷

在瀏覽器開發者工具監聽預覽發出的事件，可取得載入、開始播放、等待、停滯、播放中斷、格式備援與釋放資訊。取樣使用 `getVideoPlaybackQuality()` 讀取瀏覽器的畫格總數與掉幀數。可對照錄製紀錄判斷卡頓是否來自素材本身。

```js
document.addEventListener('game-preview-diagnostics', (event) => console.table(event.detail))
```

以兩種格式都存在的 build 執行 `BASE=http://localhost:8093 npm run verify:3d -- preview-playback`，驗證選遊戲、開場說明、停止舊影片、MP4 播放及 WebM 備援。實機 iOS Safari 和 Android Chrome 需要另外驗證。

## GitHub Actions

「3D 玩法影片錄製」以手動觸發的實體 Mac runner 執行，runner 使用 `game-media-gpu` 標籤。工作流程先跑三款優先遊戲，再依序錄製四批，留下錄製素材與報告供審查。
