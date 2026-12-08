# 角色動畫測試報告（ANIMATION_TEST_REPORT）

測試日期：2026-12-09。測試硬體：Apple M1、8 GB RAM、macOS（Darwin 24.6）。瀏覽器：Playwright Chromium，WebGL 渲染器為 `ANGLE Metal Renderer: Apple M1`，屬於真實 GPU。

## 自動化測試
| 項目 | 結果 |
|---|---|
| `npm run test`（Vitest，全專案） | **332 檔／2850 項全部通過** |
| 其中新增 `src/animations/animations.test.ts` | 13 項通過：目錄授權與 SHA256、去重、7 個動畫包解碼、Mixamo／VRoid／MMD 骨架辨識、缺骨退回舊版、同骨架來回誤差 < 1e-4、跨骨架（A-pose 對 T-pose、命名、0.7 倍比例、相反朝向）肢體方向誤差 < 0.02 rad、T-pose 推導後骨架還原、所有動作與設定檔引用的片段都存在、代表遊戲取到正確類型的動作、8 人錯開挑選片段 |
| `vue-tsc --noEmit`、`npm run build` | 通過 |
| `node scripts/animations/game-matrix.mjs --check` | 通過（295 款，無遺漏） |
| 145 隻 GLB 骨架自動對應 | 136 隻成功、9 隻退回舊動畫（名單見遷移報告） |
| E2E `motion-gameplay.spec.ts`（主持人＋2 支手機、2 隻 GLB，真實開房對局） | **7/7 通過**：001、026、101（sword）、005（hammer）、029（throw）、018（rhythm）、071（drive）。每款都驗證 GLB 角色由動捕片段驅動、套用正確的設定檔，且沒有 Fallback |
| E2E 錄影 `motion-showcase.spec.ts`（4 隻 GLB、自動玩家實際遊玩） | 通過：完整流程為加入 → 大廳 → 5 款遊戲 → 總頒獎 |
| 既有 `portal-entry` / `interactive-lobby` E2E | 本分支 4～6 項失敗；**用原本的 origin/main 在同一台機器跑也是同樣 6 項失敗**（都是無頭環境 3D 太慢造成的點擊逾時），判定為既有環境問題，不是本次修改造成 |
| Go `go test -race` | 本次沒有修改後端，**未重跑** |
| GitHub CI | 等 Draft PR 結果 |

## 效能（/dev/animations，1280×720，不鎖幀）
| 情境 | FPS |
|---|---|
| 8 隻 GLB 動捕角色 | 466–502 |
| 8 隻舊版＋8 隻動捕，共 16 隻 | 412–441 |

預覽頁的場景很單純，不等於完整遊戲場景的數字。完整遊戲場景內的新舊 FPS 對比**尚未量測**。動畫包 2.5 MB，依遊戲分 7 包延遲載入；重定向結果每個模型只算一次並快取。

## 錄影證據（本機，未放進 Git）
`~/Desktop/web-party-games-動作錄影/`：00 完整流程、01 傳送門加入與大廳揮手、02 巨龍討伐、03 敲釘子與單局頒獎、04 射飛鏢、05 節拍鼓手、06 碰碰車、07 總頒獎典禮、08 特寫（舊版左、新版右，共 14 種動作）。

## 已知問題（合併前必修）
1. **VRoid 穿裙角色在坐姿（drive）與倒地（knockback）時裙子掀起、露出底褲**：裙子沒有物理骨骼而是綁在大腿上，新版姿勢的角度更大。需要處理裙子骨骼，或對這類角色改用其他姿勢。
2. 部分遊戲的俯視鏡頭很遠（巨龍討伐、碰碰車），角色在畫面中很小，看不太出動作差異。
3. E2E 自動玩家不一定會觸發每一種動作（例如跳繩很快出局），所以每款遊戲的動作「看起來對不對」仍需要人工試玩驗收。GAME_ANIMATION_MATRIX 中只有上述 7 款標記為已驗。
4. 完整 Foot IK、Hand IK、雙人擊掌對位都尚未實作（見遷移報告的缺件表）。
