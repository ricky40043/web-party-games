# Web Party Games 交接進度紀錄（給所有協作 AI）

> 最後更新：2026-12-02 12:10 (Asia/Taipei)  
> 所在分支：`main`（未另開分支，所有變更皆已直接 commit 至 `main`）

## 目前總進度：**82 / 112 款完成**

| Tier | 範圍 | 狀態 | 備註 |
|---|---|---|---|
| P0 | `001`–`036`（36 款） | ✅ 36 / 36 完成 | 已合併於 `main` |
| P1 | `037`–`058`（22 款） | ✅ 22 / 22 完成 | 已合併於 `main` |
| **P2** | **`059`–`082`（24 款）** | **✅ 24 / 24 完成** | **已全部完成並直接 commit 於 `main`，請勿重做** |
| P3 | `083`–`112`（30 款） | ⬜ 0 / 30 規劃 | **下一步請直接從 P3 開始** |

## 本次完成項目（P2 全部 24 款 + SDK 物理工具）

1. **SDK 共用物理工具 commit**：`1fba74a`（`feat(sdk): 新增 2D 物理共用工具 physics.ts（P2 移動碰撞類用）`）
2. **P2 全部 24 款遊戲**（每款獨立 commit，包含 `frontend/src/games/<gameId>/{logic.ts,index.ts,logic.test.ts}`、`frontend/e2e/bots/<gameId>.ts` 與 `backend/internal/catalog/games.json` 對應 `implementationStatus: "done"`）：
   - `3992a14` `059-ice-push` 冰原推推樂（`joystick` + 衝撞）
   - `a82473a` `060-flag-grab` 搶旗大戰（`joystick` + 衝刺）
   - `75d6c06` `061-rock-dodge` 落石閃避（`joystick`）
   - `01ba7ff` `062-hot-floor` 熱地板跳跳（`joystick`）
   - `a26a107` `063-falling-floor` 消失的地板（`joystick`）
   - `041a4cb` `064-spin-dodge` 旋轉臂閃避（`joystick` + 跳！）
   - `c440413` `065-block-squeeze` 磚塊夾擊（`joystick`）
   - `87e7fbb` `066-sled-edge` 雪橇衝崖（`joystick`）
   - `c389748` `067-kart-dash` 小車衝刺（`tilt`）
   - `c33503d` `068-obstacle-run` 障礙跑酷（`multi-button`）
   - `4ab876d` `069-mini-triathlon` 迷你三項（`swing`）
   - `352b294` `070-burning-bridge` 燃燒的橋（`joystick`）
   - `928f521` `071-bumper-cars` 碰碰車（`joystick` + 衝刺）
   - `37a4e08` `072-coin-rush` 金幣大搜刮（`joystick` + 衝刺）
   - `cc60900` `073-trampoline` 彈跳床（`single-button`）
   - `c9b4bdc` `074-shuttle-dock` 太空接駁（`tilt`）
   - `180b273` `075-boulder-escape` 滾石逃亡（`joystick`）
   - `85675f7` `076-ice-skate-coins` 溜冰撿幣（`joystick`）
   - `211b7cf` `077-treasure-dive` 寶藏潛水（`joystick`）
   - `8c3228e` `078-treetop-treasure` 樹頂尋寶（`joystick` + 跳！）
   - `800111b` `079-platform-peril` 平台危機（`joystick` + 跳！）
   - `b3dafdf` `080-stomp-battle` 踩踩大戰（`joystick` + 跳！）
   - `fdd6862` `081-light-wave` 光波對決（`joystick` + 光波）
   - `ee6b0b1` `082-cold-front` 寒流來襲（`joystick`）
3. 已執行 `node scripts/gen-roadmap.mjs` 更新 `GAME_ROADMAP.md`（82/112 完成）。

## 驗證結果（2026-12-02 12:09 實測）
- **後端** `cd backend && go test -race -count=1 ./...`：全部 6 個套件（`catalog`、`match`、`ratelimit`、`room`、`scoring`、`ws`）通過
- **前端單元與一致性測試** `cd frontend && npm run test`：**88 / 88 測試檔通過，926 / 926 測試全過**（含 82 款遊戲 `registry.test.ts` 165 tests）
- **前端型別與建置** `cd frontend && npm run build`（`vue-tsc --noEmit` + `vite build`）：**0 錯誤**（built in 4.16s）
- **未實測項目**：P2 尚未執行 Playwright 8 人瀏覽器 E2E（24 支 bot 已齊備於 `frontend/e2e/bots/059..082.ts`），亦未進行 iOS Safari / Android Chrome 實機測試。

## 其他備忘
- 遠端 GitHub 倉庫已設為 `origin = https://github.com/ricky40043/web-party-games.git`（P2 尚未 `git push`，可視需要執行 `git push`）。
- 舊的已合併 worktree 與開發快取已清理，磁碟可用空間已恢復。
