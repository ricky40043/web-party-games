# 186–195 驗收狀態

- 先行規格：batch-186-195-plan.json，逐款查證原版文字、去重及改編設計。
- 純邏輯：60 個 JS 斷言通過（每款 6 個，包含 2/3/5/8 人），見 batch-186-195-logic-results.json。這不是 Vitest、vue-tsc 或瀏覽器測試。
- 原創 Three.js 場景、手機控制、隊伍結算與每款 E2E bot 已編寫。
- 187 改為視覺／聲音脈衝辨識，186 改為視覺強度探測；避免依賴 iOS 不支援的震動 API。
- GitHub clone 在當前執行環境無法 DNS 解析；未執行 Go race、Vitest、vue-tsc、build、Playwright、實機 FPS 或人工畫面驗收。
- 原版影片、原版截圖、實拍封面、實際遊玩影片與節奏均待驗證，media manifest cover/preview=false。所有新遊戲保持 in-progress。
