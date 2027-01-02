# ARCHITECTURE — Web Party Games

多人網頁派對遊戲平台。房主用電腦／電視開「主畫面」，玩家用手機掃 QR Code 進房，手機就是控制器。
2～8 名玩家，房主不算玩家（房主想玩可以另外用手機加入）。

## 1. 從 beauty-game 沿用了什麼

本專案是從 [beauty-game](https://github.com/ricky40043/beauty-game)（`c57b6ff`）分出來的**獨立專案**，
不共用部署、網域、Port、Session Key，不會影響 beauty-game 正式環境。

| beauty-game 既有 | 在本專案的位置 | 改動 |
|---|---|---|
| Hub-and-Spoke WebSocket（`hub.go` / `client.go` readPump/writePump） | `backend/internal/ws/` | 新增：連線依 ID 索引、可丟棄訊息分級、舊連線取代（`SESSION_REPLACED`）、每條連線限速 |
| 記憶體房間服務、4 碼純數字房號 | `backend/internal/room/` | 房間改成**自帶 mutex**；上限 8 人；顏色、角色、Ready、踢人 |
| 自動暱稱「形容詞＋動物」 | `backend/internal/names/` | 原樣複製 |
| config（環境變數＋預設值） | `backend/internal/config/` | 拿掉照片相關設定 |
| 閒置房間清理 | `ws.Hub.roomCleaner` | 同樣 2 小時；另加「全員離線 30 分鐘」 |
| Session 恢復（sessionStorage + localStorage 雙份、CHECK_ROOM → REJOIN_ROOM） | `frontend/src/stores/socket.ts` | Session Key 改 `party_games_session`；玩家重連需要 `playerToken`（beauty-game 只憑 playerId，而 playerId 會廣播給所有人） |
| 指數退避重連、部署後舊分頁自動重載 | 同上 | 原樣沿用 |
| Room Snapshot | `ws.Hub.snapshot` | 改成比賽／回合狀態 |
| 回合管理、排行榜、同分同名次 | `backend/internal/match/`、`backend/internal/scoring/` | 改成「平台名次積分」＋冪等結算 |
| QR Code 元件、toast store | `frontend/src/components/QRCodeDisplay.vue`、`stores/ui.ts` | 原樣沿用 |
| Dockerfile（前端 build → Go 測試當關卡 → alpine）、Actions 自架 runner 部署、Cloudflare Tunnel | `Dockerfile`、`docker-compose.yml`、`.github/workflows/` | 專案／容器名 `web-party-games`、主機 Port `127.0.0.1:8082`、獨立 runner label |

## 2. Host-authoritative 架構

```
 手機（Player）                 Go Backend                     主畫面（Host）
 ─────────────                 ──────────                     ──────────────
 控制器 UI                       房間 / Session / 身分            Game Loop（rAF）
 感測器、觸控           GAME_INPUT  驗證 → 只轉給房主  PLAYER_INPUT  物理、碰撞、判定
 ─────────────────────────────▶ ───────────────────────────────▶ 
                                 回合狀態機、計時、截止           
                                 冪等結算、Party Score   ROUND_RESULT
                                 ◀───────────────────────────────  原始分數
 個人分數、私人提示  CONTROLLER_STATE                HOST_TO_PLAYERS
 ◀───────────────────────────── ◀───────────────────────────────
```

- **遊戲世界只存在主畫面。** 伺服器不跑物理、不同步遊戲世界給手機；手機只拿到「控制器要長什麼樣子」與自己的私人資訊。
- **伺服器只信任「身分」不信任 payload。** `playerId` / `roomId` 一律從已驗證的連線取得，訊息裡帶的值會被忽略。
- **主畫面算原始分數，伺服器算名次與積分。** 主畫面送 `ROUND_RESULT { roundId, scores }`，伺服器負責排名、同分、Party Score、累計，並以 `roundId` 冪等。

## 3. 後端（`backend/`）

| 套件 | 職責 |
|---|---|
| `cmd/main.go` | config → catalog → RoomService → Hub → Gin routes → graceful shutdown |
| `cmd/loadtest` | 1 Host + N 玩家的真實 WebSocket 壓測，輸出輸入延遲 p50/p95/p99 |
| `internal/catalog` | 內嵌 `games.json`（112 款的單一資料來源），提供 gameId 白名單與人數範圍 |
| `internal/room` | 房間 CRUD、玩家進出、外觀、Ready、踢人。`Room` 自帶 `mu`，所有欄位只能在鎖內讀寫 |
| `internal/match` | 比賽與回合狀態機（純邏輯、無 I/O，方便單元測試） |
| `internal/scoring` | 名次（同分同名次）、Party Score、團隊分數 |
| `internal/ratelimit` | Token bucket |
| `internal/ws` | Hub、Client、訊息處理、計時器 |

### 回合狀態機

```
lobby ──START_MATCH──▶ instructions ──ROUND_BEGIN──▶ countdown(3s) ──▶ playing ──ROUND_RESULT──▶ settled
                          ▲   │                                         │  ▲                       │
                          │   └──ROUND_BEGIN{practice}──▶ …（試玩，不計分）│  │PAUSE/RESUME            │
                          │                                             ▼  │                       │
                          └──────────── 試玩結算後回到說明 ◀──────────── paused                       │
                                                                                                    │
                     NEXT_ROUND：下一款 → instructions；沒有下一款 → finished ◀──────────────────────┘
```

- 每次 `ROUND_BEGIN` 產生新的 `roundId`（UUID）。試玩與正式回合各有自己的 `roundId`，所以試玩的輸入不可能被算進正式回合。
- **截止時間**：`playing` 開始時設 `deadline = 整局上限（timeLimit，未填為 duration）+ 30 秒`。主畫面沒在期限內送結果，伺服器以 `timeout` 作廢回合（不計分），避免遊戲無限進行。暫停期間截止時間順延。
- **房主斷線**：`countdown`／`playing` 中房主斷線 → 伺服器自動暫停（`reason: host_disconnected`），60 秒內沒回來 → 回合作廢。
- **冪等結算**：同一個 `roundId` 第二次送結果只會回傳第一次的結算，不會重複加分；過期 `roundId` 直接拒絕。

### 輸入路徑（熱路徑）

1. Client 限速（離散 30/s、連續 40/s、其他 20/s；超過就丟並計數）
2. 從連線取 `roomId` / `playerId`，鎖房間檢查：`gameId`、`roundId` 等於目前回合、phase 為 `playing`、玩家在本回合名單、`sequenceNumber` 嚴格遞增
3. 加上 `serverTs` 後**只送給房主那一條連線**；連續輸入標記為可丟棄，房主佇列過半時丟舊的連續輸入、離散事件保留

### 連線與 Session

- 玩家加入拿到 `playerId` + `playerToken`；房主拿到 `hostToken`。重連必須帶 token。
- 同一身分從新連線接回時，舊連線收到 `SESSION_REPLACED` 後被關閉，且舊連線的斷線事件**不會**把玩家標成離線。
- 房主不是玩家；房主想玩就用手機加入成為玩家。

## 4. 前端（`frontend/`）

| 位置 | 職責 |
|---|---|
| `stores/socket.ts` | WebSocket、重連、Session、時鐘校正（PING/PONG 算 offset 與 RTT）、訊息分派 |
| `stores/room.ts` | 房間、玩家、比賽、回合、排行榜 |
| `sdk/` | MiniGame 介面、`GameHost`（生命週期與資源回收）、`InputSender`（序號、節流、合併）、latency 統計 |
| `controllers/` | 9 種手機控制器（Vue 元件）＋ `motion.ts`（感測器權限、校正、濾波、揮動／搖晃偵測） |
| `games/<gameId>/` | 每款遊戲一個資料夾：`index.ts`（建立 MiniGame）、`logic.ts`（純邏輯）、`logic.test.ts` |
| `games/registry.ts` | 用 `import.meta.glob` lazy load；目錄資料來自 `games.json` |
| `views/` | Home / Create / Join / Lobby / HostStage / PlayerController / NotFound |

主畫面 16:9 固定舞台（1920×1080 邏輯座標，等比縮放），遊戲大多用 Canvas 2D；需要物理的遊戲才引入 Phaser（以 lazy chunk 載入）。

## 5. 部署

應用程式 Docker image：前端測試＋build → Go race 測試＋build → alpine。
Compose 專案／應用程式容器名 `web-party-games`；獨立 Nginx 容器綁定主機 `127.0.0.1:8082`，轉送至 app 的 `8082`。
專案獨立的 Cloudflare Tunnel 終結 TLS（HTTPS / WSS；手機體感 API 需要 Secure Context），Nginx `/ws` 明確轉送 Upgrade 並設定 3600 秒逾時。
詳見 `docs/DEPLOY.md`。
