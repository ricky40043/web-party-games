# Web Party Games 交接進度紀錄（給所有協作 AI）

> 最後更新：2026-12-02 22:17 (Asia/Taipei)  
> 所在分支：`main`（已推送至 `origin/main`：`https://github.com/ricky40043/web-party-games.git`）

## 目前總進度：**112 / 112 款功能版完成**，**Three.js Low Poly 3D 全面美術重構進度：P0 全部 36 款（`001`–`036`）+ P1 全部 22 款（`037`–`058`）共 58 款已完成** 🎉

| Tier | 範圍 | 功能版狀態 | 3D 美術重構狀態 |
|---|---|---|---|
| P0 | `001`–`036`（36 款） | ✅ 36 / 36 完成 | ✅ **36 / 36 全部完成並通過視覺抽驗** |
| P1 | `037`–`058`（22 款） | ✅ 22 / 22 完成 | ✅ **22 / 22 全部完成並通過視覺抽驗** |
| P2 | `059`–`082`（24 款） | ✅ 24 / 24 完成 | ⏳ 進行中／待升級 |
| P3 | `083`–`112`（30 款） | ✅ 30 / 30 完成 | ⏳ 待升級 |

## Three.js Low Poly 3D 重構紀錄（2026-12-02）
- **P0 全部 36 款（`001`–`036`）全面 3D 升級**：
  - `5c78944`：`001-mash-sprint`（3D 動物田徑競賽，2/4/6/8 人視覺驗收通過）
  - `622865c` 第 1 批：`002-quick-fishing`、`003-mining-race`、`004-robo-arm`、`005-hammer-nails`、`006-power-generator`、`007-cliff-stop`
  - `315eaac` 第 2 批：`008-observation-test`、`009-spot-difference`、`010-quick-quiz`、`011-balloon-pump`、`012-quick-draw`、`013-lumber-chop`
  - `e1a03d5` 第 3 批：`014-pancake-flip`、`015-rowing-race`、`016-tower-stack`、`017-red-light`、`018-beat-drummer`、`019-kitchen-rhythm`
  - `2ea4c78` 第 4 批：`020-copy-clap`、`021-soda-shake`、`022-snowball-roll`、`023-stopwatch`、`024-flash-count`、`025-memory-lights`
  - `87571c5` 第 5 批：`026-jump-rope`、`027-whack-mole`、`028-basket-shot`、`029-dart-throw`、`030-firework`、`031-radish-pull`
  - `4b6c7c4` 第 6 批：`032-hot-potato`、`033-dance-copy`、`034-conductor`、`035-hotdog-catch`、`036-sandwich-stack`
  - **Playwright WebGL 實機視覺抽驗**（SwiftShader WebGL）：抽驗 6 款代表性 P0 遊戲（`002`、`007`、`012`、`021`、`027`（8人）、`032`），全部 0 console/page error、無 HUD 重疊或破圖。
- **共用 3D 引擎、角色與大廳基礎升級**：
  - `5c78944`：導入 `three` + `frontend/src/sdk/three/{engine.ts,characters.ts,particles.ts}`（12 種原創動物角色 + 9 種骨骼動畫）、Web Audio 原創 BGM 與音量控制、`001-mash-sprint` 3D 動物田徑競賽（2/4/6/8 人視覺驗收通過）。
  - `535b54b`、`b98559d`：4 碼純數字房號、重做 `HomeView.vue` / `JoinView.vue`（含 `jsqr` 相機掃碼 `QrScanner.vue`）、退出確認與電腦版 `PlayerLobby.vue` 置中卡片修正。
  - `e77e572`：新增共用 3D 舞台與頒獎台套件 `frontend/src/sdk/three/stage.ts`（`PodiumRig`、`buildShowStage`、`drawHudRankBar`、`drawPodiumHud`）。
- **P1 全部 22 款（`037`–`058`）全面 3D 升級**：
  - `5eb5688` 第 1 批：`037-tilt-maze`、`038-balance-tray`、`039-tilt-golf`、`040-flashlight-hunt`、`041-twist-sort`、`042-line-draw`
  - `81477c9` 第 2 批：`043-scratch-card`、`044-fruit-slice`、`045-jigsaw-rush`、`046-mini-logic`、`047-stroop-color`、`048-math-sprint`
  - `30558b4` 第 3 批：`049-shadow-match`、`050-flip-match`、`051-which-more`、`052-scale-guess`、`053-rotate-fit`
  - `681bdb1` 第 4 批：`054-arrow-route`、`055-color-domination`、`056-slide-puzzle`、`057-constellation`、`058-price-guess`
  - **Playwright WebGL 實機視覺抽驗**（SwiftShader WebGL）：抽驗 7 款代表性遊戲（`037`、`040`、`044`、`050`、`054`、`055`（8人）、`058`），皆 0 console/page error，並修復 5 款頂部 HUD 膠囊與主持人工具列微重疊問題後複驗通過。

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
