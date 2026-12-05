# PR83 LAN acceptance (macOS / iPhone Safari)

This is a private LAN-only development preview. No merge, public deployment, production configuration or existing checkout changes. Use a separate worktree and unused port 18082. Requires Git, Node 22, Go 1.22+ and access to the repo.

```sh
# From the existing repository
git fetch origin refs/pull/83/head
git worktree add --detach ../wpg-pr83 FETCH_HEAD
cd ../wpg-pr83
git rev-parse HEAD
# Use the active Wi-Fi interface; if en0 isn't Wi-Fi, substitute the correct interface.
LAN_IP=$(ipconfig getifaddr en0)
test -n "$LAN_IP" || { echo "Find your Wi-Fi IPv4 address first"; exit 1; }
echo "Host and phone: http://$LAN_IP:18082"
(cd frontend && npm ci && npm run build) || exit 1
mkdir -p backend/static
cp -R frontend/dist/. backend/static/
(cd backend && go build -o /tmp/wpg-pr83-server ./cmd) || exit 1
cd backend
env -u WPG_MEDIA_ADDRESS_FILE PORT=18082 ENV=development FRONTEND_URL="http://$LAN_IP:18082" CORS_ORIGINS="http://$LAN_IP:18082" /tmp/wpg-pr83-server
```

Open the printed URL on the Mac host and on an iPhone connected to the same trusted Wi-Fi. Allow incoming connections in the macOS firewall for this process only. Do not forward ports or expose to internet. If Wi-Fi client isolation is enabled, use another trusted network. Check /api/health first. Create a room on Mac; scan the host QR with the iPhone Camera app (not the site's camera scanner, which may need HTTPS), or enter the room code manually in Safari. Both devices must use the LAN URL, not localhost. HTTP LAN supports ordinary WebSocket; secure-context features such as wake lock/camera may be unavailable. Stop with Ctrl-C; remove the separate worktree only when finished.

## Physical device checklist (not yet run)

- Safari normal mode: select Pikachu, wait for high-quality model, rotate, confirm. Full-body transparent cutout of same pose, no pedestal or square backdrop; Flow video silent. No host actor before Join.
- Tap Join during absorption, twice. Exactly one actor emerges from host vortex, falls and lands. Confirm same character ID and phone remains controller.
- Change to fox in lobby, then back to Pikachu; no host entry replay, no previous-character image. Reconnect Safari, no replay.
- Disable WebGL if possible or use a browser/device without it; exact portrait fallback still joins. Block video separately; CSS backup. Enable iOS Reduce Motion; selection stays usable.
- Cancel, invalid room, valid nonexistent room, double tap. Capture host and iPhone screen recordings with a shared visible start cue. Record iPhone model, iOS/Safari version, SHA, network and pass/fail. Do not report real device pass based on Chromium.

Current browser evidence belongs to the commit identified in each Actions run. The older f1b78fd passed 3 portal tests and 5 lobby tests; artifact 15950776534. New transparent capture tests require fresh CI. No new model assets are included.
