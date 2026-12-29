# WEBSOCKET_PROTOCOL

端點：`/ws`（正式環境走 WSS）。每則訊息都是 JSON：`{ "type": "…", "data": { … } }`。單則上限 16 KB。

**身分原則**：`roomId`、`playerId`、是否房主，一律由伺服器從「這條連線已驗證的 Session」決定。
訊息裡帶的 `roomId` / `playerId` 只在加入與重連時使用，其他時候被忽略。

## 1. 連線與房間

| 方向 | type | data | 說明 |
|---|---|---|---|
| C→S | `CREATE_ROOM` | `{ hostName? }` | 開房，這條連線成為房主 |
| S→C | `ROOM_CREATED` | `{ roomId, hostToken, joinUrl, snapshot }` | |
| C→S | `JOIN_ROOM` | `{ roomId, playerName?, character? }` | 沒帶名字自動配暱稱（除非房間要求取名）。房間任何階段都能加入，見〈中途加入〉；滿員回 `ROOM_FULL` |
| S→C | `JOIN_SUCCESS` | `{ roomId, playerId, playerToken, snapshot }` | `playerToken` 是重連憑證，**不會**出現在任何廣播裡 |
| C→S | `CHECK_ROOM` | `{ roomId, playerId }` | 重連前問房間與身分還在不在 |
| S→C | `ROOM_STATUS` | `{ exists, roomId, playerExists }` | |
| C→S | `REJOIN_ROOM` | `{ roomId, playerId, playerToken }` 或 `{ roomId, hostToken }` | |
| S→C | `REJOIN_SUCCESS` | `{ role, playerId?, snapshot }` | |
| S→C | `SESSION_REPLACED` | `{}` | 同一身分從別的連線接回，這條連線即將被關閉 |
| C→S | `LEAVE_ROOM` | `{}` | 房主離開 = 關房 |
| S→C | `ROOM_CLOSED` | `{ reason }` | |
| C→S | `PING` | `{ t }` | `t` 為用戶端 `performance.now()` 換算的毫秒 |
| S→C | `PONG` | `{ t, serverTime }` | 用戶端據此算 RTT 與時鐘 offset |

## 2. 大廳

| 方向 | type | data | 權限 |
|---|---|---|---|
| C→S | `SET_APPEARANCE` | `{ color?, character? }` | 玩家；顏色不可與他人重複 |
| C→S | `SET_READY` | `{ ready }` | 玩家 |
| C→S | `RENAME_PLAYER` | `{ name }` | 玩家，大廳中 |
| C→S | `KICK_PLAYER` | `{ playerId }` | 房主；被踢者收到 `KICKED` 並斷線，同一 `playerId` 不能再接回 |
| C→S | `UPDATE_SETTINGS` | `{ selectionMode: "custom"\|"random", playlist: gameId[], rounds, practice, intro, requireNickname }` | 房主，大廳中 |
| S→C | `ROOM_UPDATED` | `{ snapshot }` | 任何大廳變動都廣播完整 snapshot（≤8 人，體積小，不需做差異） |
| C→S | `LOBBY_INPUT` | `{ action, x?, z? }` | 玩家，大廳中；拖曳軸 `x,z` 各為 −1～1，回中或放開送兩軸 0 |
| S→C | `LOBBY_STATE` | `{ roomId, lobby }` | 向房間廣播伺服器認可的移動與互動 |
| S→C | `LOBBY_HIGHFIVE_RESULT` | `{ roomId, outcome }` | 只回覆按下擊掌的玩家；`success`、`out_of_range`、`cooldown`、`busy` 或 `unavailable`；成功時另一人仍從大廳狀態看到互動 |

## 3. 比賽與回合

| 方向 | type | data | 權限／條件 |
|---|---|---|---|
| C→S | `START_MATCH` | `{ force?, soloMobile? }` | 房主；≥2 名連線玩家；`soloMobile: true` 時允許 1 名手機玩家；非 `force` 時需全員 Ready |
| S→C | `MATCH_STARTED` | `{ snapshot }` | 進入第一款的 `instructions` |
| C→S | `ROUND_BEGIN` | `{ practice }` | 房主；`instructions` 階段 |
| S→C | `ROUND_COUNTDOWN` | `{ round, startsAt }` | `startsAt` 為伺服器時間（ms），3 秒後 |
| S→C | `ROUND_PLAYING` | `{ round }` | 伺服器計時器觸發 |
| C→S | `ROUND_PAUSE` / `ROUND_RESUME` | `{ roundId }` | 房主 |
| S→C | `ROUND_PAUSED` / `ROUND_RESUMED` | `{ round, reason }` | `reason`: `host` / `host_disconnected` |
| C→S | `ROUND_RESULT` | `{ roundId, scores: {playerId: number}, lowerIsBetter?, teams?: {playerId: teamId}, details? }` | 房主；冪等 |
| S→C | `ROUND_SETTLED` | `{ round, result, standings }` | 試玩回合 `result.practice = true`、不加分 |
| C→S | `ROUND_ABORT` | `{ roundId, restart?, next? }` | 房主跳過本款。`restart: true` 重新開始這款；`next: true` 遊戲進行中提前結束、不計分並**直接**進下一款（伺服器回 `ROUND_NEXT` 或 `MATCH_FINISHED`，帶 `skipped: roundId`；試玩回合則回 `ROUND_ABORTED` 並回到說明） |
| S→C | `ROUND_ABORTED` | `{ round, reason }` | `host` / `timeout` / `host_lost` |
| C→S | `NEXT_ROUND` | `{}` | 房主；`settled`（正式）或 `aborted` 之後 |
| S→C | `MATCH_FINISHED` | `{ standings, history }` | |
| C→S | `RETURN_TO_LOBBY` | `{}` | 房主；保留玩家，清掉比賽 |
| C→S | `REMATCH` | `{}` | 房主；同一批玩家、同一份清單重新開打 |

`round` 物件：`{ roundId, gameId, index, total, practice, phase, roster: playerId[], startsAt, endsAt, pausedAt }`。

手機單人模式在回合開始時若只有一名連線玩家，伺服器補入 `idle-opponent` 作為無操作對手。此 ID 不屬於房間玩家、無連線及輸入憑證，也不列入累計排行榜；若有第二名真人加入，下個回合使用真人名單。0 名玩家時使用前端既有本機試玩，不發送 `START_MATCH`。

### 中途加入

比賽開始後隨時可以 `JOIN_ROOM`，直到坐滿 `snapshot.maxPlayers`（含暫時斷線的人）。
名單（`round.roster`）在 `ROUND_BEGIN` 那一刻鎖定為「當時連線中的玩家」，之後到回合結束都不變：

| 加入時的階段 | 何時上場 |
|---|---|
| `instructions` | 這一款 |
| 試玩的 `countdown`／`playing`／`paused` | 試玩結束、同一款正式開始時 |
| 正式的 `countdown`／`playing`／`paused`、`settled`、`aborted` | 下一款；已是最後一款則等回大廳開下一場 |
| `status: finished`（總頒獎） | 回大廳開下一場 |

- 不在名單的人：伺服器拒收 `GAME_INPUT`，主畫面的 `InputGate` 也拒收直連輸入；結算只看名單，主畫面多報的分數會被忽略。
- 新玩家總分從 0 開始並出現在 `standings`；比賽結束時若從未上過正式回合，就不列入最終 `standings`。
- 清單依開賽人數挑選。加人後若超過某款的 `maxPlayers`，`ROUND_BEGIN` 回 `TOO_MANY_PLAYERS`，房主可用 `ROUND_ABORT` 跳過。
- 主畫面重整會讓這一款回到 `instructions`，等待中的人因此直接上場。

## 4. 遊戲輸入（玩家 → 伺服器 → 只給房主）

```jsonc
// C→S
{ "type": "GAME_INPUT", "data": {
  "gameId": "001-mash-sprint",
  "roundId": "6f3c…",
  "sequenceNumber": 42,          // 每回合從 1 開始，嚴格遞增
  "timestamp": 1764662400123.4,  // 用戶端時間換算成「伺服器時鐘」的毫秒（offset 由 PING/PONG 估得）
  "inputType": "press",           // 離散：press / release / swing / shake / tap / choice / beat
                                  // 連續：axis / tilt / drag（以 continuous: true 標示）
  "continuous": false,
  "inputData": { }
}}
// S→Host
{ "type": "PLAYER_INPUT", "data": { …上面全部…, "playerId": "…", "serverTs": 1764662400140 } }
```

伺服器拒絕（並計數，不回錯誤以免放大流量）：
- 不在房間、不是玩家、被踢、或已被新 Session 取代的連線
- `roundId` 不是目前回合（過期事件）、`gameId` 不符、phase 不是 `playing`
- 玩家不在本回合名單（見〈中途加入〉）
- `sequenceNumber` 不大於已收過的最大值（重送、亂序的舊連續輸入）
- 超過限速

送出頻率（用戶端 `InputSender`）：連續輸入固定 25 Hz、只送最新狀態（新的覆蓋舊的）；離散事件立即送、保序。

### 直連加速（WebRTC）

| 方向 | type | data | 說明 |
|---|---|---|---|
| Player→S→Host | `RTC_SIGNAL` | `{ signal }`，主畫面收到 `{ playerId, signal }` | `playerId` 由伺服器填，payload 裡帶的會被忽略 |
| Host→S→Player | `RTC_SIGNAL` | `{ playerId, signal }` | 只能送給自己房間的玩家 |

`signal` 為 `{ sid, kind: "offer"\|"answer", sdp }`，上限 12 KB。連上後手機的每則 `GAME_INPUT` **兩條路都送**：
伺服器那份照舊驗證、轉送；直連那份由主畫面的 `InputGate`（`sdk/direct-link.ts`）做相同檢查與限速。
兩份以 `(roundId, playerId, sequenceNumber)` 去重、先到先用，所以直連失敗時自動等同原本的行為。
一個回合的第一則輸入送出時直連還沒開，該回合就全程只走伺服器。大廳移動、控制器狀態與結算不走直連。

### 主畫面 → 手機

| 方向 | type | data | 說明 |
|---|---|---|---|
| Host→S | `HOST_TO_PLAYERS` | `{ roundId, targets?: playerId[], state }` | 沒有 `targets` = 全部玩家 |
| S→Player | `CONTROLLER_STATE` | `{ roundId, state }` | `state` 由遊戲定義，例如 `{ prompt, buttons, score, locked }` |

## 5. 斷線與其他通知

| type | 對象 | data |
|---|---|---|
| `PLAYER_CONNECTION` | 全部 | `{ playerId, connected }`（同時有 `ROOM_UPDATED`）；主畫面的遊戲收到後呼叫 `onPlayerDisconnected` |
| `HOST_CONNECTION` | 全部 | `{ connected }` |
| `KICKED` | 被踢者 | `{}` |
| `ERROR` | 單一連線 | `{ code, message }` |

錯誤碼：`BAD_MESSAGE`、`BAD_PAYLOAD`、`ROOM_NOT_FOUND`、`ROOM_FULL`、`NAME_REQUIRED`、`NAME_TAKEN`、`NOT_HOST`、`NOT_IN_ROOM`、
`BAD_TOKEN`、`KICKED`、`BAD_PHASE`、`STALE_ROUND`、`NOT_ENOUGH_PLAYERS`、`TOO_MANY_PLAYERS`、`NOT_ALL_READY`、`EMPTY_PLAYLIST`、`COLOR_TAKEN`、`RATE_LIMITED`、`UNKNOWN_TYPE`。

## 6. Snapshot

`REJOIN_SUCCESS`、`ROOM_UPDATED` 等帶的 `snapshot`：

```jsonc
{ "rev", "maxPlayers", "roomId", "hostName", "hostConnected", "status": "lobby|playing|finished",
  "settings": { "selectionMode", "playlist", "rounds", "practice", "intro", "requireNickname" },
  "players": [{ "id", "name", "avatar", "color", "character", "ready", "connected", "total" }],
  "match": null | { "matchId", "playlist", "index", "round", "standings", "history" },
  "joinUrl", "serverTime" }
```

`rev` 每組一份快照就加 1。廣播在解鎖後送出，順序可能對調；用戶端收到同房間 `rev` 較小的快照要丟掉，免得退回上一個階段。

### 回合時間倍率

`ROUND_BEGIN` 可帶 `timeScale`（0.5～2，預設 1；不合法拒絕開始）。伺服器鎖定倍率並回傳於 `round.timeScale`，`round.duration` 為實際秒數（允許小數），截止時間以毫秒計算。開場 3、2、1、斷線及暫停安全時限、30 秒結算寬限維持真實時間。
