# 全遊戲驗收

112 款各自開房、獨立測試，八分片執行，避免一款失敗阻斷其餘遊戲。檢查 WebGL、Bot 操作、正式結算、玩家結果、畫布移除、排行榜；保存錯誤、素材 HTTP 狀態及畫面。GitHub Actions 使用 SwiftShader，不能作為 Metal 60 FPS 驗收，也不能代替人工畫面檢查。截圖與報告不提交。

本機啟動已建置的後端後，在 frontend 執行：

```bash
BASE=http://localhost:8093 MEDIA_GL=metal AUDIT_PLAYERS=8 npx playwright test -c playwright.audit.config.ts
BASE=http://localhost:8093 MEDIA_GL=metal AUDIT_PLAYERS=2 npx playwright test -c playwright.audit.config.ts
BASE=http://localhost:8093 MEDIA_GL=metal GAMES=095-ufo-catch,112-mountain-relay npx playwright test -c playwright.audit.config.ts
```

輸出位於 frontend/audit-results/。原 FPS 驗收工具仍獨立執行。
