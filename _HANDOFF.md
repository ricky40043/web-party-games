# Web Party Games 交接進度紀錄（給所有協作 AI）

> 最後更新：2026-12-02 12:48 (Asia/Taipei)  
> 所在分支：`main`（已推送至 `origin/main`：`https://github.com/ricky40043/web-party-games.git`）

## 目前總進度：**112 / 112 款全部完成（M1～M5 里程碑全數達成）** 🎉

| Tier | 範圍 | 狀態 |
|---|---|---|
| P0 | `001`–`036`（36 款） | ✅ 36 / 36 完成 |
| P1 | `037`–`058`（22 款） | ✅ 22 / 22 完成 |
| P2 | `059`–`082`（24 款） | ✅ 24 / 24 完成 |
| P3 | `083`–`112`（30 款） | ✅ 30 / 30 完成 |

## 最後收尾紀錄（P3 剩餘 12 款）
- **合併已於 worktree 完成之 7 款**：`093-sunset-standoff`、`094-cookie-cutter`、`095-ufo-catch`、`097-on-off`、`100-cage-catch`、`102-stinger-stomp`、`109-triple-challenge`
- **收尾補齊並提交 3 款**：
  - `256c5cb` `098-crane-blame` 起重機危機
  - `23f547a` `104-sumo-boss` 相撲魔王（修復測試出圈倒數時機誤差 + 補齊 E2E bot）
  - `d126604` `111-pinball-arcade` 彈珠台（補齊 E2E bot）
- **全新開發並提交 2 款**：
  - `9c65a07` `105-castle-crash` 魔王城突擊（三階段合作攻城：攻城槌破門 → 閃箭奪鑰匙 → 王座踢炸彈打暗影魔王）
  - `7dc8305` `110-rescue-op` 救援大作戰（洪水漲潮合作救援：搬運小動物與補給箱回高地撤離點）
- 所有舊 worktree 與已合併分支均已清理完畢，僅留乾淨 `main`。

## 全量驗證結果（2026-12-02 12:47 實測）
- **後端** `cd backend && go test -race -count=1 ./...`：全部 6 個測試套件（`catalog`、`match`、`ratelimit`、`room`、`scoring`、`ws`）通過
- **前端單元與一致性測試** `cd frontend && npm run test`：**118 / 118 測試檔通過，1,284 / 1,284 測試全過**（含全部 112 款遊戲的 `registry.test.ts` 225 tests）
- **前端型別檢查與建置** `cd frontend && npm run build`（`vue-tsc --noEmit` + `vite build`）：**0 錯誤**（built in 3.91s）

## 後續待辦清單（誠實回報未實測與改善項）
1. **瀏覽器 8 人 E2E**：P0（`001`–`036`）已跑完 8 人 E2E；**P1（`037`–`058`）、P2（`059`–`082`）、P3（`083`–`112`）** 尚未跑 Playwright 8 人 E2E（全部 112 支 bot 均已備齊於 `frontend/e2e/bots/`）。
2. **真機實測與平衡調整**：iOS Safari / Android Chrome 體感實機尚未測試；P3 魔王血量（`101`/`102`/`103`/`104`/`105`）、非對稱主角輪替平衡（`093`–`100`）與 3 人拆彈分隊（`086`）待真人試玩微調。
3. **平台優化備忘**：`Touchpad.vue` grid 支援每格圖示/顏色、`MultiButton.vue` 十字方向鍵版面、後端同分比較浮點數小容差、以及 CI/CD 部署檔（`Dockerfile`、`docker-compose.yml`、`.github/workflows/deploy.yml`）。
