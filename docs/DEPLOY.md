# 地端 CI/CD 部署

正式網址：https://web-party-games.ricky-nova.com

GitHub Actions 在 main push 或手動執行時，先於 GitHub 主機執行 Go race 測試、gofmt 檢查、前端測試與建置；通過後才交給地端專用 runner 部署。PR 僅執行測試。

## Server 設定

- Runner：`/home/ricky/github-runner-web-party-games`
- 工作目錄：`/home/ricky/github-runner-web-party-games/_work`，不與其他 repo 共用
- 使用者：`ricky`，具 docker 群組權限
- Label：`web-party-games-deploy`
- systemd：`actions.runner.ricky40043-web-party-games.ricky-web-party-games-deploy.service`（開機啟動）
- 環境檔：`/opt/web-party-games/.env`，擁有者 `ricky:ricky`、權限 `600`；父目錄權限 `700`

環境檔內容（不上版控）：

```env
PORT=8082
ENV=production
FRONTEND_URL=https://web-party-games.ricky-nova.com
CORS_ORIGINS=https://web-party-games.ricky-nova.com
MAX_PLAYERS_PER_ROOM=8
# ROOM_ID_LENGTH 已停用：房號固定 4 碼純數字
```

## 網路與 HTTPS

```text
HTTPS / WSS web-party-games.ricky-nova.com
  → Cloudflare TLS
  → 專用 cloudflared tunnel: web-party-games
  → http://127.0.0.1:8082
  → web-party-games-proxy:8080 (Nginx)
  → web-party-games:8082 (Go + 前端靜態檔)
```

Tunnel 設定：`/etc/cloudflared/web-party-games.yml`；systemd：`cloudflared-web-party-games.service`（開機啟動）。
憑證保留在 server 的 `~/.cloudflared/`，不提交至 repo。現有共用 `cloudflared.service` 與 `beauty-game` 設定不變。

`deploy/nginx.conf` 設定 HTTP/1.1、Upgrade／Connection headers、3600 秒 read/send timeout，並將 Cloudflare 轉入的 HTTP 請求重新導向 HTTPS。前端每 2 秒傳送應用層 PING，後端亦有 WebSocket ping/pong，維持閒置連線。

此主機 Docker 自動子網池已用盡，Compose 指定已確認無衝突的 `10.250.11.0/24`；移到別台主機前應重新檢查子網。
只有 Nginx 發布 `127.0.0.1:8082`；不占用主機 `8081`，不修改既有容器或全域 Docker 設定。

## 手動部署與檢查

在專案 checkout 執行：

```bash
bash scripts/deploy.sh
docker compose --project-name web-party-games --env-file /opt/web-party-games/.env ps
docker compose --project-name web-party-games --env-file /opt/web-party-games/.env logs --tail 80
curl --fail http://localhost:8082/api/health
curl --fail https://web-party-games.ricky-nova.com/api/health
systemctl status actions.runner.ricky40043-web-party-games.ricky-web-party-games-deploy.service
systemctl status cloudflared-web-party-games.service
```

部署固定使用 Compose project `web-party-games`，等待 app 與 proxy 健康後，再檢查主機上的 health endpoint。Nginx 會重新解析 Docker DNS，app 重建換 IP 後可恢復轉送。

部署會重新啟動本專案應用程式，清除記憶體中的房間與比賽。iOS／Android 體感授權仍需真人裝置測試。
