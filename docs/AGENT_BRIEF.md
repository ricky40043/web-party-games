# 小遊戲開發 Agent 共同說明（P0 平行開發用）

你在 `web-party-games` 的一個**獨立 git worktree** 裡工作（你目前的工作目錄）。其他 agent 同時在做別款遊戲，所以：

## 只能動這些檔案
- `frontend/src/games/<gameId>/`（`index.ts`、`logic.ts`、`logic.test.ts`，需要的話可以再加檔案）
- `frontend/e2e/bots/<gameId>.ts`（Playwright 機器人，見下）
- `backend/internal/catalog/games.json` 裡**你那一款**的 `"implementationStatus"`：完成後從 `"planned"` 改成 `"done"`（只改那一行）

**不要**改 SDK、控制器、stores、views、其他遊戲、GAME_ROADMAP.md（由主控合併後統一產生）。
如果你認為 SDK/控制器真的缺功能，先在遊戲資料夾內自己解決；解決不了就在最後回報裡寫清楚需要什麼，不要自己改共用程式。

## 開工前先讀
1. `GAME_SDK.md`、`CLAUDE.md`
2. 範本：`frontend/src/games/001-mash-sprint/`（index.ts / logic.ts / logic.test.ts）與 `frontend/e2e/bots/001-mash-sprint.ts`
3. SDK 型別 `frontend/src/sdk/types.ts`、繪圖工具 `frontend/src/sdk/draw.ts`、執行器 `frontend/src/sdk/runtime.ts`
4. 你要用的控制器 `frontend/src/controllers/*.vue`（看它送出的 inputType / inputData）
5. 目錄 `backend/internal/catalog/games.json` 裡你那款的 duration、controllerType、mechanic

## 環境
```bash
export PATH=/opt/homebrew/bin:/usr/local/go/bin:$PATH
# worktree 沒有 node_modules：用主專案的（symlink，不要 npm install）
ln -s /Users/ricky/Desktop/web-party-games/frontend/node_modules frontend/node_modules
cd frontend
npx vitest run src/games/<gameId>    # 你的邏輯測試
npx vitest run src/games/registry.test.ts   # 改成 done 之後，驗證定義與目錄一致
npx vue-tsc --noEmit                 # 全專案型別檢查必須 0 錯誤
```
**不要**跑 Playwright、不要起伺服器（這台電腦同時有很多 agent，瀏覽器 E2E 由主控統一跑）。

## 品質要求（不可妥協）
- 完整玩法、勝負判定、`getResult()` 回傳每位名單內玩家的原始分數；2～8 人都要能玩（用 `ctx.players.length` 動態排版，`draw.lanes` / `draw.grid` 可用）
- 規則與計分寫在 `logic.ts`（純邏輯、不碰 DOM），`logic.test.ts` 測規則、邊界、同分、結束條件
- 時間判定用 `ctx.inputTime(input)`（伺服器時鐘 ms）而不是收到的時間，抵消網路延遲差異；遊戲時間用 `update(dt, now)` 的 `now`（秒）或 `ctx.gameTime()`
- 一律透過 `ctx.after / ctx.setTimeout / ctx.addListener / ctx.requestFrame`，不得直接用 window 的版本
- 時間到（`now >= ctx.duration`）或提早分出勝負時要結束：`getResult()` 回傳非 null（可順便呼叫 `ctx.end()`）
- 連續輸入（搖桿、傾斜、拖曳）玩家斷線時 `onPlayerDisconnected` 要把該玩家的輸入歸零；超過 500ms 沒更新也視為放開
- 用 `ctx.sendToPlayers(state, [playerId])` 在手機上顯示提示／個人狀態／按鈕（例如題目選項），注意頻率（同一人 ≥300ms 一次）
- 體感遊戲（swing/shake/tilt）必須同時支援替代操作送來的輸入（`inputData.fallback: true`，力道可能是固定值）
- 美術全部用 Canvas 自己畫（可用 emoji），1920×1080 座標；明亮、活潑；顯示倒數（`draw.timerBar`）、玩家顏色與名字
- 不得使用任天堂或任何既有作品的角色、名稱、圖片、音效、關卡
- 所有使用者看得到的文字用繁體中文

## e2e 機器人 `frontend/e2e/bots/<gameId>.ts`
匯出 `default async (page, index, host) => {}`：在手機頁面上反覆操作直到 `await roundOver(page)` 為 true。
用 `tap(page, testId)` 送 pointerdown。控制器 testId：`btn-main`、`btn-<buttonId>`、`btn-hold`、`lane-<n>`、`cell-<n>`、`crank`、`freepad`、`joystick`、`btn-swing`（揮動替代）、`btn-shake`（搖晃替代）、`toggle-fallback`、`enable-motion`。
體感遊戲的機器人要先點 `toggle-fallback` 改用按鍵（無頭瀏覽器沒有感測器，控制器通常已自動切換，存在時才點）。
hold-release 需要 pointerdown 後再 `dispatchEvent('pointerup')`。機器人要讓不同 index 表現不同，最後名次才有差異。
需要讀題目的遊戲（測驗類）可以讀 `page.getByTestId('controller-prompt')` 或直接亂猜——重點是流程能跑完。

## 完成時
1. `implementationStatus` 改 `done`，跑上面三個指令全過
2. 在 worktree 裡 commit（只 add 你的檔案）：`git add frontend/src/games/<gameId> frontend/e2e/bots/<gameId>.ts backend/internal/catalog/games.json && git commit -m "feat(game): <編號> <名稱>"`，訊息最後加一行 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
3. 最後回報（繁體中文）：分支名稱、commit SHA、玩法摘要、計分方式、測試結果（實際輸出的通過數）、已知限制。不要宣稱沒有驗證過的事。

## P0 累積的經驗（P1 起必讀）
- **連續輸入的心跳**：控制器在狀態非零時每 250ms 重送最新值，所以不能用「500ms 沒收到」判斷放開。搖桿／傾斜以最近一筆的值為準（放開時會立刻送 0）；累計型（crank 的 angle）用「500ms 沒有實際增量」判斷停止。斷線時一律歸零。
- **傾斜（tilt）**：送連續 `tilt` `{x, y}`，範圍 -1..1，y 往前傾（遠離自己）為正。沒有感測器或玩家選按鍵時，控制器自動換成虛擬搖桿，送出的一樣是 `tilt`（testId `joystick`）。
- **觸控板 free 模式**：連續 `drag` `{x, y, down}`（0..1 正規化座標，down=1 表示手指按著）與離散 `tap` `{x, y}`。grid 模式的 rows/cols 可以用 `sendToPlayers({ rows, cols })` 每題改。
- **節奏控制器** 可用 `controller.buttons` 給每條軌道 label 與 color。
- **時長要算得進去**：題數 × 每題時間若超過 games.json 的 duration，不要自己在 create 裡偷改 `ctx.duration`，在回報裡寫「需要把 duration 改成 N 秒」，主控會改目錄（伺服器的作廢期限依目錄計算）。
- **機器人**：`tap()` 已內建 1 秒逾時；自己寫 `dispatchEvent`／`mouse` 操作時也要能在按鈕消失後結束（全域 actionTimeout 5 秒）。拖曳搖桿可對 `joystick` 元素派發 `pointerdown`/`pointermove`/`pointerup`（帶 clientX/clientY、pointerId、`pointerType:'touch'`）。
- **磁碟空間**：這台電腦空間很少。不要產生大檔、不要 npm install、不要跑瀏覽器。

## P3（團隊／非對稱／魔王／複合）規則
- **分隊一律用** `import { teams } from '@/sdk'`：`teams.makeTeams(ids, 2, ctx.random)` 平均分隊（人數差 ≤1、同回合結果固定）。
  3、5、7 人會不平均：隊伍總分若是「隊員表現相加」，用 `teams.handicap()` 補正人少的隊。
- **團隊計分**：`getResult()` 回傳每人的個人貢獻分數（scores）＋ `teams: teams.teamMap(t)`。
  伺服器會「先依隊伍總分排名、全隊拿同一個名次積分，再依個人占隊內比例加 0～20 分」。
  若遊戲只有隊伍分數、沒有個人貢獻，用 `teams.splitTeamScore()` 平分。
  隊伍總分是伺服器把 scores 相加算的，所以**要補正就把補正後的值放進每個人的 scores**。
- **非對稱（一對多）**：用 `teams.rotation(ids, turns, ctx.random)` 決定每段的主角，回合切成數段讓多數人輪到一次；
  每人的原始分數是「當主角時的表現 + 當逃跑方時的表現」換算成同一個尺度，最後個人排名（不傳 teams）。
  主角與其他人的手機控制器可以不同：用 `ctx.sendToPlayers({ prompt, buttons, ... }, [id])` 分別送。
- **魔王（合作）**：全員對魔王，個人排名依「傷害／貢獻」；打倒魔王時全員原始分數各 +固定獎勵（不影響名次差但讓分數好看）。
- **人數限制**：目錄的 minPlayers 都是 2，2 人時也要能玩（例如 1 對 1、或 2 人同隊挑戰電腦／魔王）。
- 可用 `import { physics } from '@/sdk'`（steer / collide / keepInRect / spawnRing / StickState）做移動與碰撞。
- **注意**：主專案資料夾同時有另一個 AI 在做 P2。你只在自己的 worktree 裡工作，不要去主專案資料夾改任何東西。
