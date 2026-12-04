# 核心玩法分類

`games.json` 的 `category` 是每款遊戲唯一的主類別；依勝負條件與核心操作選擇，不依控制器或隊伍形式分類。`controllerType`、`playStyle`、`supportedModes`、`difficulty` 與 `implementationStatus` 保留各自語意，不重複計數。正式版 done；測試版 in-progress；planned 不開放遊玩。

新增遊戲必須選以下一類（`frontend/src/catalog.ts` 的 coreCategories 同步）。

1. 連打、蓄力與力量控制
2. 反應與時機
3. 精準操控與瞄準
4. 節奏與音樂
5. 觀察、記憶與問答
6. 解謎、策略與心理戰
7. 競速與闖關
8. 生存與障礙閃避
9. 玩家攻防、碰撞與追捕
10. 運動與球類
11. 收集、搶奪與搬運
12. 協作分工與任務
13. 魔王合作戰
14. 複合關卡與接力挑戰

本次 001–285 分類沿用已確認的分類方案；其餘規則與狀態不變。遊戲選單分類數量依搜尋與版本條件即時計算。Roadmap 由 `node scripts/gen-roadmap.mjs` 產生統計。新增遊戲須通過 catalog 分類完整性測試。
