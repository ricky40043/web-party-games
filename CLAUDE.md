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
- **不使用任天堂或任何既有作品的角色、名稱、圖片、音效、模型、關卡。** UI 可使用 Canvas／SVG；3D 美術優先使用經審查、合法可再散布的原創資產，音效可使用合法素材或 Web Audio 合成。
- 不得為了讓 build 過而刪測試或跳過錯誤。

## 新增一款遊戲的流程

0. 先依 `GAME_ROADMAP.md` 擴充計畫完成 `docs/game-research/<sourceId>.md`。每批十款，先查證原版核心規則、去重、確認改編設計並先寫邏輯測試及 E2E 驗收規格，再實作。原版影片與截圖分析可延後，必須記錄 videoVerification/screenshotVerification: pending；核心規則不明不得開工，完整驗收前不得標 done。 已沿用的來源不得新增重複 gameId，組合挑戰只做編排。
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

## 美術資產升級（優先於舊 Low Poly 開發規範）

- **雙版本美術架構（必守）**：新遊戲與改造遊戲一律使用共用 `ArtStyleManager`（`hostArtStyle`）與 `AssetManager`（`frontend/src/sdk/three/asset-system.ts`），不得自行重複開發 Asset Loader；保留 `Classic`（Q 版）並逐步補齊 `Detailed`（精細版），與 `QualityManager` 畫質設定完全解耦。尚未完成精細版之遊戲須明確標記為未完成，不得以舊模型冒充。
- 正式場景、怪物與道具優先使用經視覺審查的原創或可合法商用、改作、公開再散布的 GLB/glTF、PBR 與 HDRI；保留來源、作者、授權與 SHA256 於 `asset-registry.json` 與 `THIRD_PARTY_ASSETS.md`。不得使用既有作品 IP。
- Box/Sphere/Cone 等基礎幾何可用於碰撞、警示區、程序化功能與臨時備援；不可將它們冒充精緻正式美術。不要為了換美術修改玩法與計分，不得忽略完整場景構圖與背景。
- **大廳場地與道具嚴禁純幾何拼裝（必守）**：大廳 3D 場地與互動道具（武器、投擲物、建築裝飾、地面）一律必須使用 `frontend/public/game-assets/` 中的真實 `.glb`/`.gltf` 模型、PBR 貼圖（`materials/*/{map,normalMap,roughnessMap}.jpg`）與 HDRI 環境光（`hdri/*.hdr`）；禁止再以無貼圖的 `BoxGeometry`/`CylinderGeometry`/`SphereGeometry`/`ConeGeometry` 隨便拼湊場地或道具。預設大廳場地為 `sky_castle`（星光浮島）。
- **動態多人鏡頭（必守）**：近距離鏡頭為優先原則；適用動態鏡頭之遊戲須使用共用 `GroupCameraController`（玩家集中時拉近、分散時拉遠、重新集中平滑回縮），不適用者使用經人工驗證之合理固定構圖。
- 必須先實機預覽素材再整合；CI 通過不等同美術驗收。美術 PR 必須在合併前提供真實 1920×1080 WebGL 截圖（Classic vs Detailed、1/4/8 人）、真實資產載入狀態與效能記錄；人工未核准即維持 Draft，不得宣告完成。
