# 196–205 驗收狀態

- 先完成十款來源規則查證（各 sourceId 文件包含 MarioWiki 原版文字連結）、玩法差異、3D設計、單元及 E2E 規格，再實作。
- 60個同源 JS 斷言通過（每款6個，含2/3/5/8人、非法輸入、斷線），詳見 batch-196-205-logic-results.json；非 Vitest/TypeScript 或瀏覽器測試。
- 已新增十款獨立 Three.js 場景、手機控制、兩款益智盤面同步、E2E bots、205款目錄及媒體 manifest。
- 197 以移動／停止選擇直射／拋射；202 使用兩次按鍵蓄力與射門；204/205 改為限時短局（離散盤面、相同序列），不重現原版全部長局等級；200 多人平均計分。以上是網頁版設計決策。
- 當前執行環境 git ls-remote DNS 解析失敗，未完成完整 Vitest、vue-tsc、Vite、Go race、Playwright 與人工驗收。原版影片、截圖、真機FPS、實拍封面、影片與節奏均未驗證，不標 done。
- #36 尚未合併，本批以 feat/games-186-195 為基底；先合併 #36 後再將本 PR base 改回 main。現有 CI workflow 只在 PR target main 時自動執行，stacked PR 不宣稱 CI 已執行。
