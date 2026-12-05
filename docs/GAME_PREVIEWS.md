# 3D 玩法影片

選遊戲頁只在開啟單款詳細資料時載入影片。詳細資料及開場說明優先播放 H.264 MP4，若讀取或解碼失敗則試播 WebM。可見的影片會自動靜音循環播放，維持 16:9 並保留手機操作示意。切換遊戲、離開說明或將分頁移至背景時會暫停並釋放舊來源。

`frontend/public/media` 裡的 JPG、影片與品質紀錄由錄製工具產生。`frontend/src/gameMedia.json` 由 `node scripts/gen-game-media.mjs` 依檔案與紀錄更新。新版素材通過自動驗收後顯示「實際 3D 玩法示範」，既有版顯示「實際遊戲預覽・待更新」。

## 本機錄製

在 macOS 專案根目錄執行。腳本會檢查 Node.js、Go、FFmpeg、前端依賴與 Playwright Chromium，並透過 Homebrew 安裝缺少的系統套件。第一次安裝依賴需要網路。

```bash
./record-media.sh
./record-media.sh --covers-only
./record-media.sh --videos-only --refresh --range 113-295
./record-media.sh --retry
./record-media.sh --range 113-125
./record-media.sh --game 113,114-returning-disc,115
./record-media.sh --report
./record-media.sh --range 113-125 --commit
```

- 預設掃描有實作檔的 `done` 和 `in-progress` 遊戲，依照素材及驗收紀錄補齊缺項。`--game` 和 `--range` 可搭配 `--covers-only`、`--videos-only`、`--retry` 或 `--report`。
- `--videos-only` 保留現有 JPG 和封面驗收檔。背景改版後搭配 `--refresh` 更新舊版影片，重跑時會略過已通過目前 Git 版本驗收的影片。
- 每輪建置前後端並啟動綁定本機隨機通訊埠的測試伺服器。每次只錄一款，每局有四名 Bot。Playwright 檢查 Chromium 的 Metal renderer 和實際遊戲畫布的 WebGL renderer。設定 `MEDIA_HEADED=1` 可用可見視窗錄製。
- 腳本在錄製期間防止 Mac 閒置睡眠。每款驗收後立即儲存素材，單款失敗會繼續處理下一款。按 Ctrl+C 會結束本輪並釋放資源。再次執行會跳過通過驗收的素材。
- 本輪錄製 log、伺服器 log 和驗收報告存於 `.record-media/<本輪識別碼>/`。腳本結束時重新產生並核對 `frontend/src/gameMedia.json`。失敗原因存於對應的 `<遊戲 ID>.attempt.json`。
- `--commit` 從目前版本建立本機新分支，只提交本輪已驗收的素材和更新後的清單。使用前須清空 Git 暫存區，並提交或備份原有的素材變更。
- 可設定 `MEDIA_OUTPUT_DIR` 將錄製與報告指向獨立的候選素材目錄，適用於測試與審查。錄製與驗收所需的工具均在本機執行。

## 擷取與驗收

- CDP Screencast 擷取整個 960 × 540 的主持人舞台，包含遊戲 3D 場景與 2D HUD。錄製時隱藏主持人工具列，維持分頁前景。Bot 從手機控制器送出正常 WebSocket 操作。
- 以 CDP 來源時間戳找出離 30 FPS 輸出採樣點最近的原始畫格。逐片段驗證有效來源 FPS ≥ 27、動態重複率 ≤ 10%，以及沒有超過 150 毫秒的來源間隔或動態停格。只對含刻意靜止提示的遊戲，在 compositor 仍持續供應畫格時排除靜止時段。
- 047 錄製兩種答題模式及 4 秒答題設定。064 涵蓋單臂及雙臂。069 錄製游泳、騎車、跑步。093–100 示範角色輪替。105 錄製三段攻城，109 錄製反應、記憶、估算。110 錄製搬運與洪水預警後的救援。112 錄製三種路況及交棒。單一階段的遊戲太早結算時會接錄正式重賽。必要時會剪接各階段片段，長度可超過 15 秒。
- FFprobe 檢查成品編碼、解析度、像素格式、畫格數、幀率、長度及聲音軌。FFmpeg 解碼檢查黑畫面。成品為 960 × 540、30 FPS，通常約 10～15 秒。MP4 採用 H.264、`yuv420p` 和 fast start，目標小於 2 MB。WebM 使用 VP9。同時記錄有效畫格、停格、Bot 輸入、必要階段、Git SHA、大小及影片內容雜湊。
- JPG 取自遊玩中的代表性片段並獨立驗證。失敗會記錄至 `<遊戲 ID>.attempt.json`，保留既有的有效影片和驗收紀錄。成功重試後由新紀錄取代失敗紀錄。
- 自動驗收之後仍需以影片與封面確認角色、道具、HUD、操作及關卡畫面。需要分享逐款清單時執行 `node scripts/report-game-media.mjs`。

## 播放診斷

在瀏覽器開發者工具監聽預覽發出的事件，可取得載入、開始播放、等待、停滯、播放中斷、格式備援與釋放資訊。取樣使用 `getVideoPlaybackQuality()` 讀取瀏覽器的畫格總數與掉幀數。可對照錄製紀錄判斷卡頓是否來自素材本身。

```js
document.addEventListener('game-preview-diagnostics', (event) => console.table(event.detail))
```

以兩種格式都存在的 build 執行 `BASE=http://localhost:8093 npm run verify:3d -- preview-playback`，驗證選遊戲、開場說明、停止舊影片、MP4 播放及 WebM 備援。實機 iOS Safari 和 Android Chrome 需要另外驗證。

## GitHub Actions

「3D 玩法影片錄製」以手動觸發的實體 Mac runner 執行，runner 使用 `game-media-gpu` 標籤。工作流程依遊戲目錄逐款錄製，並將候選素材和報告上傳供審查。
