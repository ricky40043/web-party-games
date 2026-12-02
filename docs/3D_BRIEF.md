# 遊戲 3D 改版規範（Three.js Low Poly 派對風格）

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
- 風格：明亮、圓潤、Low Poly（`flatShading`、少面數幾何）、陽光天空、柔和陰影；用原創造型，不用任何既有作品的角色或場景。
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
4. 不用跑瀏覽器：主控合併後會統一錄封面與動畫並逐款看畫面，有問題會回頭請你修。
