# GAME_SDK — 小遊戲開發規範

## 1. 檔案結構

```
frontend/src/games/
  registry.ts                 # 目錄（games.json）＋ lazy loader
  001-mash-sprint/
    index.ts                  # export default defineGame({...})
    logic.ts                  # 純邏輯：狀態、規則、計分（不碰 DOM）
    logic.test.ts             # Vitest
```

**一款遊戲一個資料夾**，資料夾名稱 = `gameId`。禁止把多款遊戲的邏輯寫進同一個 Vue 元件。
目錄資料（名稱、分類、人數、時長、控制器、P0–P3、狀態）只在 `backend/internal/catalog/games.json` 維護，前後端共用。

## 2. 定義一款遊戲

```ts
import { defineGame } from '@/sdk'

export default defineGame({
  gameId: '001-mash-sprint',
  instructions: ['狂按手機上的大按鈕', '每按一下角色就往前跑', '最先衝過終點的人獲勝'],
  thumbnail: '🏃',                      // emoji 或 /thumbs/xxx.svg
  controller: { type: 'single-button', label: '衝！' },
  scoring: { lowerIsBetter: false, unit: '步' },
  create: (ctx) => new MashSprint(ctx),  // 回傳 MiniGame
})
```

`defineGame` 會把 `games.json` 的 `name / description / category / minPlayers / maxPlayers / duration / controllerType / supportedModes / difficulty / implementationStatus` 合併進來；
`controller.type` 與目錄不一致時，`registry.test.ts` 會失敗。

## 3. MiniGame 生命週期

```ts
interface MiniGame {
  initialize(): void | Promise<void>      // 建立場景（不要開始計時）
  loadAssets?(): Promise<void>            // 載入圖片、音效
  start(): void                           // 3、2、1 結束時呼叫，開始計時
  onPlayerInput(input: PlayerInput): void // 已通過伺服器驗證的輸入
  update(dt: number, now: number): void   // 每個 animation frame，dt 秒
  pause(): void
  resume(): void
  onPlayerDisconnected(playerId: string): void // 必須停止該玩家的連續動作
  onPlayerReconnected?(playerId: string): void
  getResult(): GameResult | null          // 遊戲結束時回傳；null = 還沒結束
  destroy(): void
}
```

`GameHost`（`sdk/host.ts`）負責呼叫順序：
`initialize → loadAssets → (說明 / 倒數) → start → [update × N, onPlayerInput …] → getResult() 非 null → 送 ROUND_RESULT → destroy`。

## 4. GameContext（`ctx`）

| 成員 | 說明 |
|---|---|
| `ctx.players` | 本回合名單：`{ id, name, color, character, avatar }[]`（順序固定，可當車道編號） |
| `ctx.stage` | 1920×1080 的容器元素；`ctx.createCanvas()` 建立自動縮放的 canvas |
| `ctx.practice` | 試玩回合 |
| `ctx.duration` | 整局上限秒數（目錄的 `timeLimit`，未填則為 `duration`；可在 `create` 內覆寫）。可調題數或秒數的遊戲，`timeLimit` 必須容得下最大設定，`duration` 只當預估值顯示 |
| `ctx.random` | 以 `roundId` 為種子的亂數（同一回合重整主畫面也會得到相同關卡） |
| `ctx.inputTime(input)` | 把輸入換算到伺服器時鐘；用戶端時間不可信時（偏差 >1 秒）退回 `serverTs` |
| `ctx.now()` | 伺服器時鐘的現在 |
| `ctx.sendToPlayers(state, targets?)` | 更新手機控制器（提示文字、按鈕、私人分數） |
| `ctx.setTimeout / setInterval / addListener / requestFrame` | **一律用這些**，`destroy` 時由 SDK 自動回收 |
| `ctx.audio` | Web Audio 合成音效（`beep / hit / success / fail / countdown`），destroy 時關閉 |
| `ctx.end()` | 遊戲提早結束（例如所有人都到終點） |

## 5. 結果

```ts
interface GameResult {
  scores: Record<string, number>  // 每位名單內玩家的原始分數（Raw Score），缺的人視為最差
  lowerIsBetter?: boolean         // 例如時間、距離誤差
  teams?: Record<string, string>  // 團隊遊戲：playerId → teamId
  details?: Record<string, string>// 顯示用，例如「12.3 m」
}
```

伺服器據此排名（同分同名次）並給 Party Score：1～8 名 100/80/65/50/40/30/20/10。試玩不計分。
團隊遊戲：先以隊伍總分排名，隊員都拿隊伍名次的積分，再依個人貢獻佔隊內比例加最多 20 分。

## 6. 控制器

| `controller.type` | 元件 | 送出的輸入 |
|---|---|---|
| `single-button` | `SingleButton.vue` | `press`（`{}`） |
| `multi-button` | `MultiButton.vue` | `press` `{ id }` — 按鈕由 `controller.buttons` 或主畫面 `sendToPlayers({ buttons })` 決定 |
| `swing` | `SwingController.vue` | `swing` `{ dir: 'up'|'down'|'left'|'right', power: 0..1 }`；替代：按住蓄力放開 |
| `shake` | `ShakeController.vue` | `shake` `{ power: 0..1 }`；替代：連打按鈕 |
| `tilt` | `TiltController.vue` | 連續 `tilt` `{ x: -1..1, y: -1..1 }`；替代：虛擬搖桿 |
| `joystick` | `Joystick.vue` | 連續 `axis` `{ x, y }`＋按鈕 `press` `{ id: 'a' }` |
| `hold-release` | `HoldRelease.vue` | `press` / `release` |
| `rhythm` | `RhythmPad.vue` | `beat` `{ lane }`；`controller.buttons` 可給每條軌道的 label 與 color（例如 🔪、↑） |
| `touchpad` | `Touchpad.vue` | 連續 `drag` `{ x, y, dx, dy }`、離散 `tap` `{ x, y, cell? }`；`mode: 'crank' | 'grid' | 'free'` |

**連續輸入的心跳**：`InputSender` 在狀態非零時每 250ms 重送一次最新狀態，所以「500ms 沒收到輸入」不能拿來判斷玩家放開。
搖桿／傾斜請以「最近一筆的值」為準（歸零時控制器會立刻送 0）；累計型輸入（crank 的 `angle`）請用「500ms 沒有實際增量」判斷停止。
主畫面仍應在 `onPlayerDisconnected` 時把該玩家的連續狀態歸零。

體感（`controllers/motion.ts`）：iOS 需使用者手勢內呼叫 `DeviceMotionEvent.requestPermission()`；
非 Secure Context、未授權、不支援或玩家選擇「改用按鍵」時，自動切換觸控替代。開始前做方向校正，
訊號經低通濾波，揮動／搖晃有門檻、冷卻時間與防重複觸發。揮動類遊戲會顯示「握牢手機、與旁人保持距離」。

## 7. 新增一款遊戲的完成條件

1. 有完整玩法、勝負判定、`getResult()`，2～8 人都能玩（不能等比放大的用分組、輪替或平行賽道）
2. `logic.test.ts` 覆蓋規則與計分；`registry.test.ts` 自動驗證介面與目錄一致
3. `npm run test`、`npm run build`、`go test -race ./...` 全過
4. `games.json` 的 `implementationStatus` 改成 `done`，執行 `node scripts/gen-roadmap.mjs` 更新 GAME_ROADMAP.md
5. 獨立 commit

`implementationStatus` 只有 `planned` / `in-progress` / `done`。**只有 `done` 會出現在選單裡**，不得用假畫面標成 done。

### 回合時間倍率（timeScale）

房主可於每款遊戲說明選擇 0.5～2 倍，預設 1。`ctx.duration` 與 `ctx.gameTime()`、`update(dt, now)`、`ctx.after` 仍使用原本邏輯秒；Runtime 將實際時間換成邏輯時間，因此整局、內部題目與原有規則一起調整，不需逐款更改常數。`ctx.now()` 與 `ctx.inputTime()` 亦轉換到相同時間基準；伺服器驗證及延遲統計維持真實時間。`ctx.setTimeout` / `setInterval` 乘倍率但維持原先暫停語義。`draw.timerBar` 顯示實際剩餘秒數。自訂倒數或秒數文字應使用 `realSeconds(value, ctx.timeScale)`。遊戲節奏、移動動畫及 BGM 也會隨倍率變慢或變快；提早完成條件不變。各遊戲內獨立繪製的秒數文字仍需視覺驗收，不可宣稱全部已實測。

**滑動持續移動（`swipeRepeatMs`）**：玩家自己停下時，手機另送一則 `inputType: 'stop'`。網路有延遲時，停止前送出的移動可能停止後才到；遊戲要用 `ctx.inputTime(stop)` 比對每一步的處理時間，把停止後才處理到的那幾步退回（見 054 的 `logic.stop`）。

**遊戲專用手機元件**：一律登記在 `controllers/async-phone-controllers.ts`（gameId → 動態 import），不要在 `ControllerPanel.vue` 直接 import，否則所有手機進房都要多載它和它的相依（例如 Three.js）。

### 共用單次揮動控制器

所有 `type: 'swing'` 遊戲共用 SwingController。預設起動門檻為 8 m/s²，快速轉腕可用陀螺儀輔助；採樣窗最多約 90ms（在下一筆有效樣本結算），回落或反轉可提前結束，冷卻 350ms 且必須回到安靜區才重新啟動。`swingDirection` 是操作提示與事件語意，不再以峰值方向拒絕揮動；`measuredDir` 保留感測方向供除錯。力道維持 0..1。手機顯示感測加速度、已偵測次數與力道，暫停／鎖定／斷線／取消觸控不送出動作。連續 ShakeDetector 的門檻及規則不變。需要在實機檢查靈敏度及誤觸，合成資料不能代表所有手機。

### 測試版上架政策

`implementationStatus: 'in-progress'` 且已有遊戲模組的遊戲會在正式平台自選清單出現，標示「測試版」，可照常開局、試玩、計分與重賽。隨機抽選仍僅使用 `done`；`planned` 禁止選取。正式驗收通過後才將狀態改為 `done`。隔離 CI 直接驗收測試版而非修改目錄狀態。新開發遊戲沿用此政策，不需逐一更動選單。
