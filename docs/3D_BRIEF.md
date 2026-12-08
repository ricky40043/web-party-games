# 遊戲 3D 改版規範（Three.js 資產驅動派對風格）

P0、P1 已有 3D 改版可照抄（`001`～`013`、`037`～`058`）。P2 依同一套做法改。

## 原則
- **只換畫面，不改玩法。** `logic.ts` 與 `logic.test.ts` 原則上不動（玩法、計分、2～8 人、斷線處理都在那裡，測試已經驗證）。
  若畫面真的需要 logic 多吐一點資料（例如物件的高度、朝向），只能**新增唯讀的 getter**，不能改既有行為，測試必須全過。
- `index.ts` 改成：`PartyThreeEngine` 3D 場景 ＋ 一層透明 2D HUD（`ctx.createCanvas()`，`pointerEvents = 'none'`）。
  3D 場景建構放在同資料夾的 `scene3d.ts`。
- **一律用 SDK**：`import { three, draw, defineGame, ... } from '@/sdk'`、`import * as THREE from 'three'`。
  - 引擎：`new three.PartyThreeEngine(ctx.stage, { skyTop, skyBottom, fogColor, fogNear, fogFar, fov })`
  - 角色：`new three.PartyCharacter(player, index)`，`setAnimation(...)`（動畫見 `CHARACTER_ANIMS`）、`setFacing`、`update(dt)`
  - 粒子：`three.ParticleSystem`（dust / confetti / spark）
  - 舞台小物：`three.createTree`、`three.createBalloonPost`、`three.buildShowStage`
  - HUD：`draw.timerBar`、`three.drawHudRankBar`（底部即時排名）、結束後 `three.drawPodiumHud` 頒獎台（約 3 秒，`PODIUM_SEC`，之後 `getResult()` 才回傳結果）
- **資源規則不變**：迴圈只用 `ctx.requestFrame`，計時用 `ctx.setTimeout`，`destroy()` 要 `engine.dispose()`、`particles.dispose()`、停 BGM。
- 倒數期間（`initialize()` 之後、`start()` 之前）就要有畫面：開場運鏡＋角色 idle（照 037 的 `preTick`）。
- 主畫面 16:9（1920×1080 HUD 座標）。**頂部右側是主持人工具列（約 x > 1350、y < 90），不要把 HUD 放那裡**；頂部中央放倒數條，底部放排名膠囊。
- 2～8 人都要看得清楚：每人的角色用玩家顏色（`PartyCharacter` 會處理），頭上有名牌；相機要把所有人框進畫面。
- 風格：依各遊戲美術方向，使用風格統一的正式美術模型、材質、光影與鏡頭；不以 `flatShading` 或幾何拼裝為預設。只使用原創或合法可再散布素材，不用既有作品 IP。
- 效能：8 人時 60fps。幾何與材質重用；不要每幀 new 物件；陰影只開必要的物件。
- 文字一律繁體中文。

## 參考範例（先讀）
- `frontend/src/sdk/three/`（engine、characters、particles、stage）
- `frontend/src/games/037-tilt-maze/`（index.ts ＋ scene3d.ts：每人一座台、開場運鏡、頒獎台）
- `frontend/src/games/001-mash-sprint/`（賽道型）、`044-fruit-slice/`（每人一區）
- 用 `git show 5eb5688 -- frontend/src/games/037-tilt-maze/index.ts` 看 2D→3D 的改法

## 驗收（每款）
1. `cd frontend && npx vitest run src/games/<id> src/games/registry.test.ts src/sdk` 全過
2. `npx vue-tsc --noEmit` 0 錯誤
3. 一款一個 commit：`feat(3d): <id> <名稱> 升級為 Three.js Low Poly 3D`
4. 必須在合併前執行瀏覽器渲染與人工美術驗收，記錄實際資產載入、1/4/8 人畫面、完整遊玩錄影與效能；未驗收維持 Draft。

## 美術資產升級（優先於舊 Low Poly 開發規範）

- **雙版本美術架構（必守）**：新遊戲與改造遊戲一律使用共用 `ArtStyleManager`（`hostArtStyle`）與 `AssetManager`（`frontend/src/sdk/three/asset-system.ts`），不得自行重複開發 Asset Loader；保留 `Classic`（Q 版）並逐步補齊 `Detailed`（精細版），與 `QualityManager` 畫質設定完全解耦。
- 正式場景、怪物與道具優先使用經視覺審查的原創或可合法商用、改作、公開再散布的 GLB/glTF、PBR 與 HDRI；保留來源、作者、授權與 SHA256 於 `asset-registry.json` 與 `THIRD_PARTY_ASSETS.md`。不得使用既有作品 IP。
- Box/Sphere/Cone 等基礎幾何可用於碰撞、警示區、程序化功能與臨時備援；不可將它們冒充精緻正式美術。不要為了換美術修改玩法與計分，不得忽略完整場景構圖與背景。
- **動態多人鏡頭（必守）**：近距離鏡頭為優先原則；適用動態鏡頭之遊戲須使用共用 `GroupCameraController`（玩家集中時拉近、分散時拉遠、重新集中平滑回縮），不適用者使用經人工驗證之合理固定構圖。
- 必須先實機預覽素材再整合；CI 通過不等同美術驗收。美術 PR 必須在合併前提供真實 1920×1080 WebGL 截圖（Classic vs Detailed、1/4/8 人）、真實資產載入狀態與效能記錄；人工未核准即維持 Draft，不得宣告完成。
