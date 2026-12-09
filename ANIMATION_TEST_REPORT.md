# 角色動畫測試報告（ANIMATION_TEST_REPORT）

測試日期：2026-12-09。測試硬體：Apple M1、8 GB RAM、macOS（Darwin 24.6）。瀏覽器：Playwright Chromium，WebGL 渲染器為 `ANGLE Metal Renderer: Apple M1`，屬於真實 GPU。

## 自動化測試
| 項目 | 結果 |
|---|---|
| `npm run test`（Vitest，全專案） | **332 檔／2854 項全部通過**（第二批補件後） |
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
`~/Desktop/web-party-games-動作錄影/`：00 完整流程、01 傳送門加入與大廳揮手、02 巨龍討伐、03 敲釘子與單局頒獎、04 射飛鏢、05 節拍鼓手、06 碰碰車、07 總頒獎典禮、08 特寫（舊版左、新版右，共 14 種動作）、09 裙子修正前後。

## 裙子走光修正（2026-12-09）
- 原因：VRoid 的裙子骨骼（`J_Sec_*_Skirt*`）掛在**大腿骨**下面。VRoid 用彈簧物理讓裙子保持下垂，遊戲沒有布料物理，所以坐下、躺下、踢腿時整片裙子跟著大腿翻起。
- 修正：`core/skirt.ts` 的 `SkirtFollow` 在每次動畫更新後，把掛在大腿下的次級骨骼轉回「相對骨盆的原本垂掛角度」，保留 22% 跟隨大腿讓裙子仍會蓋在腿上。不修改任何網格權重，所以褲裝與 Mixamo 骨架不受影響（單元測試已驗證）。
- 驗證：vroid-vivi、vroid-cis-aisa、vroid-victoria 的開車、坐下、擊倒、迴旋踢、前踢、側翻，修正前後並排錄影 `09-裙子修正-左修正前vs右修正後.mp4`。修正後沒有底褲外露；側翻倒立時看到的白色是裙子內襯。
- 單元測試新增 2 項，全專案 **2852 項通過**。

## 第二批補件（2026-12-09）
- 動畫總數 204 段（真人動捕 123、手工 81）。新增 CMU 30 段、100STYLE 舞蹈 6 段、原創手勢 3 段（拍手、男生握拳振臂、女生雙腳跳 V 字手，身體皆為真人動捕）；招手改為原創單手過頭揮手。
- 每段新動作都逐幀審片；CMU 原始錄製先用手部速度分析切成單次動作。淘汰：GracefulArms、FairySteps、Robot、SwingShoulders、Star（舞蹈），CMU 的開車、拳擊、開槍、樂器、亢奮走路（重複或太誇張）。
- 遊戲設定檔新增 armwrestle、golf、hoop、disc、lumber、drum、conduct、clap、flag、cold、ride、skate、kitchen、rake、stun；預設設定檔的遊戲從 166 款降到 141 款。
- E2E 真實對局：004 比腕力（全程 arm-wrestle）、015 划船（row-stroke）、020、123、082 寒流（shiver）、005（女生贏了播雙腳跳歡呼）、124（被砸中播 dizzy）全部通過。
- 選角 E2E：character-selection、mobile-picker-visibility、preview-no-placeholder、portal-entry、interactive-lobby、full-character-library 全部通過（本機改用 :8093 後端；:8082 是本機另一個 nginx 服務）。
- 動畫包共 3.5 MB（gzip 約 2.5 MB），依遊戲分 7 包延遲載入。
- 錄影：`10-新動作-女生左vs男生右.mp4`、`11-選角流程與大廳打招呼.mp4`。

## 預設設定
動作品質預設為「強化」（動捕＋腳掌防穿地＋裙子修正），儲存鍵 `wpg.motionQuality.v3`。主持端齒輪選單可以切回舊版。

## 已知問題
1. 部分遊戲的俯視鏡頭很遠（巨龍討伐、碰碰車），角色在畫面中很小。
2. E2E 自動玩家不一定會觸發每一種動作，每款遊戲仍需人工試玩驗收；目前標記已驗的只有 7 款。
3. 完整 Foot IK、Hand IK、雙人擊掌對位尚未實作（見遷移報告的缺件表）。
4. 裙子修正只處理「掛在大腿下」的次級骨骼。若有模型把裙子頂點直接綁在大腿骨上（沒有裙子骨），這個修正無效，需要逐一目視檢查。
