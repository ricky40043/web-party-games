# CLAUDE.md

Web Party Games：手機當控制器的多人網頁派對遊戲平台（Go + Vue 3），現有 112 款原創小遊戲，擴充規劃涵蓋三個來源版本的 292 個主要候選項目（去重後的模組數待確認）。
所有面向使用者的文字都是**繁體中文**。從 beauty-game 分出來的獨立專案，不要動到 beauty-game。

先讀：`ARCHITECTURE.md`（架構）、`WEBSOCKET_PROTOCOL.md`（訊息）、`GAME_SDK.md`（寫遊戲）、`GAME_ROADMAP.md`（進度）。

## 指令

```bash
./start.sh                                   # 後端 :8082 + 前端 :3355
cd backend && go test -race ./...            # 單元 + WebSocket 整合（含 8 人模擬、隔離、重連、冪等結算、壓力）
cd backend && go run ./cmd/loadtest -players 8 -seconds 10   # 對執行中的伺服器量輸入延遲 p50/p95/p99
cd backend && gofmt -l ./cmd ./internal      # 必須沒有輸出
cd frontend && npm run test                  # Vitest（遊戲邏輯、SDK 資源回收、控制器濾波、registry 一致性）
cd frontend && npm run build                 # vue-tsc + vite build
cd frontend && npm run e2e                   # Playwright：1 Host + 8 玩家跑完第一批遊戲（需先起後端與 build）
node scripts/gen-roadmap.mjs                 # 依 games.json 重新產生 GAME_ROADMAP.md
```

## 不能違反的規則

- **伺服器只信任連線身分。** `playerId` / `roomId` 從 Client 取，不從 payload 取。玩家輸入只轉給房主。
- **Room 欄位只能在 `room.mu` 內讀寫。** 廣播一律在解鎖之後做（先組好 payload 再 unlock）。改完跑 `go test -race`。
- **結算以 `roundId` 冪等。** 不要新增任何繞過 `match.Settle` 加分的路徑。
- **遊戲資源一律透過 `ctx`**（`ctx.setTimeout`、`ctx.addListener`、`ctx.requestFrame`、`ctx.audio`），不要直接呼叫 `window.setTimeout` / `addEventListener` / `requestAnimationFrame`，否則 destroy 收不乾淨。`sdk/host.test.ts` 會檢查。
- **`implementationStatus: done` 只能給完整可玩的遊戲**（玩法、勝負、計分、2～8 人、測試）。不能用假畫面或假資料標完成。
- **不使用任天堂或任何既有作品的角色、名稱、圖片、音效、模型、關卡。** 美術用 Canvas／SVG／emoji 自己畫，音效用 Web Audio 合成。
- 不得為了讓 build 過而刪測試或跳過錯誤。

## 新增一款遊戲的流程

0. 先依 `GAME_ROADMAP.md` 擴充計畫的優先順序完成 `docs/game-research/<sourceId>.md`：實查原版規則、截圖及影片連結並記錄來源與時間戳（原版圖鑑、操作規則與截圖足以確認核心玩法時，可先實作；完整影片無法觀看須標記 video-pending，待影片差異查證及完整驗收後才可標 done。規則不明不得開工，不得假稱已觀看。），分開記載原版及網頁改編規則，先去重再確定 gameId；不可由名稱猜測。只從「去重後的新開發隊列」取工作；existingMappings 已沿用的來源不得新增 gameId 或選單，組合挑戰只做編排。
1. 在 `frontend/src/games/<gameId>/` 建 `index.ts`、`logic.ts`、`logic.test.ts`（見 GAME_SDK.md）
2. 完成 2–8 人實際遊玩、正式結算及人工視覺驗收，錄製實際封面與流暢玩法影片後，`games.json` 該款才改 `done`；跑 `node scripts/gen-roadmap.mjs`。候選清單在 `docs/game-expansion.json`，未完成者不得加入正式選單。
3. `npm run test && npm run build`、`go test -race ./...` 全過
4. 一款一個 commit：`feat(game): 0xx 名稱`

## 已知陷阱（沿用自 beauty-game 的經驗）

- 單頁 App 部署後舊分頁會繼續跑舊程式；`socket.ts` 重連時比對主程式檔名，不同就重載一次。使用者回報「沒有這功能」先懷疑舊分頁。
- 手機頁用 `h-[100dvh]` + `overflow-hidden` + `touch-action: none`，避免捲動、縮放、網址列伸縮造成誤觸。
- iOS 的 `DeviceMotionEvent.requestPermission()` 必須在點擊事件的同一個呼叫堆疊裡；非 HTTPS 一律沒有感測器。
- 部署會重啟伺服器並清掉所有記憶體中的房間。
- 本機 shell 的 PATH 可能沒有 `/opt/homebrew/bin`（node、gh 都在那）。
