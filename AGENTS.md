# AGENTS.md

給所有 AI 開發代理（Claude Code、Codex 等）的共同規範。細節以 `CLAUDE.md` 為準，兩份內容需保持一致。

## 開工前

1. 讀 `ARCHITECTURE.md`、`WEBSOCKET_PROTOCOL.md`、`GAME_SDK.md`、`GAME_ROADMAP.md`
2. 依 `GAME_ROADMAP.md` 的順序做下一款狀態為「規劃」的遊戲；第一批 001–010 完成前不做其他款

3. 每批十款，先查證原版核心規則、去重、確認改編設計並先寫邏輯測試及 E2E 驗收規格，再實作。原版影片與截圖分析可延後，必須記錄 videoVerification/screenshotVerification: pending；核心規則不明不得開工，完整驗收前不得標 done。

## 每完成一款遊戲

1. 更新 Game Registry（`backend/internal/catalog/games.json` 的 `implementationStatus`；前端 registry 會自動掃描 `games/*/index.ts`）
2. 新增或更新測試（至少 `logic.test.ts`）
3. 執行 `cd backend && go test -race ./...`、`cd frontend && npm run test && npm run build`
4. 修正錯誤（不得刪測試、不得跳過）
5. `node scripts/gen-roadmap.mjs` 更新 GAME_ROADMAP.md
6. 建立獨立 commit

## 禁止事項

- 為了新增一款遊戲而破壞既有遊戲
- 把只有名稱、假畫面或未實作的遊戲標成 `done`
- 移除既有測試來通過 build
- 把多款遊戲的邏輯集中在同一個 Vue 元件
- 使用任天堂或其他既有作品的角色、商標、圖片、音效、模型或關卡
- 在遊戲程式裡直接使用 `window.setTimeout`、`addEventListener`、`requestAnimationFrame`（改用 `ctx` 提供的版本）
- 從 payload 讀 `playerId` / `roomId` 當作身分

## 驗收時必須誠實回報

- 延遲數字只能來自實測（`cmd/loadtest` 或主畫面延遲面板），註明測量環境，不可推測
- iOS Safari / Android Chrome 實機測試需要真人裝置；沒有實測就寫「未實測」

## 美術資產升級（優先於舊 Low Poly 開發規範）

- **雙版本美術架構（必守）**：新遊戲與改造遊戲一律使用共用 `ArtStyleManager`（`hostArtStyle`）與 `AssetManager`（`frontend/src/sdk/three/asset-system.ts`），不得自行重複開發 Asset Loader；保留 `Classic`（Q 版）並逐步補齊 `Detailed`（精細版），與 `QualityManager` 畫質設定完全解耦。尚未完成精細版之遊戲須明確標記為未完成，不得以舊模型冒充。
- 正式場景、怪物與道具優先使用經視覺審查的原創或可合法商用、改作、公開再散布的 GLB/glTF、PBR 與 HDRI；保留來源、作者、授權與 SHA256 於 `asset-registry.json` 與 `THIRD_PARTY_ASSETS.md`。不得使用既有作品 IP。
- Box/Sphere/Cone 等基礎幾何可用於碰撞、警示區、程序化功能與臨時備援；不可將它們冒充精緻正式美術。不要為了換美術修改玩法與計分，不得忽略完整場景構圖與背景。
- **大廳場地與道具嚴禁純幾何拼裝（必守）**：大廳 3D 場地與互動道具（武器、投擲物、建築裝飾、地面）一律必須使用 `frontend/public/game-assets/` 中的真實 `.glb`/`.gltf` 模型、PBR 貼圖（`materials/*/{map,normalMap,roughnessMap}.jpg`）與 HDRI 環境光（`hdri/*.hdr`）；禁止再以無貼圖的 `BoxGeometry`/`CylinderGeometry`/`SphereGeometry`/`ConeGeometry` 隨便拼湊場地或道具。預設大廳場地為 `sky_castle`（星光浮島）。
- **動態多人鏡頭（必守）**：近距離鏡頭為優先原則；適用動態鏡頭之遊戲須使用共用 `GroupCameraController`（玩家集中時拉近、分散時拉遠、重新集中平滑回縮），不適用者使用經人工驗證之合理固定構圖。
- 必須先實機預覽素材再整合；CI 通過不等同美術驗收。美術 PR 必須在合併前提供真實 1920×1080 WebGL 截圖（Classic vs Detailed、1/4/8 人）、真實資產載入狀態與效能記錄；人工未核准即維持 Draft，不得宣告完成。
