# 3D lobby / portal plaza

Based on the existing 148-character catalog; no external assets or new IP. No homepage, media, music, game registry or local practice implementation changes.

## Protocol
- Full room snapshots contain lobby revision and poses. LOBBY_STATE contains only room ID, revision and complete poses. Client discards older revisions and other-room messages.
- LOBBY_INPUT is separate from GAME_INPUT: move with normalized x/z, highfive, wave, skip (legacy slap remains accepted). No target ID, position, damage or score accepted from clients.
- Room lock validates authenticated player, room phase, input frequency, finite axes, speed, arena bounds, 1.85-unit contact reach, 750 ms action cooldown. Nearby high fives pair both players without knockback or stun. Legacy slap still uses a 350 ms hit pause. Entry locks controls for 3.4 s plus stagger; skip settles the same entry for all viewers.
- Rejoin keeps server pose and player ID; resumed player omits the rest of their own entry presentation. Late joins during a round get a persistent pose without an entry replay. Existing room ready/start rules are unchanged.
- Room phase gates inputs; no periodic movement survives a release/disconnect or enters the game engine. Position is server-owned; local render interpolates.

## Rendering
- Character series cards use the first character’s portrait. Opening a series starts a carousel at its first character; search and direct selection still work. One actual PartyCharacter preview is reused on previous/next. Idle rotates within ±45°, and a tap (or keyboard activation) plays one wave, separate from drag. Reduced motion keeps the preview still. Confirmation alone changes the selected ID; cancel leaves it unchanged. The picker and player badges use 148 pre-rendered model portraits in one WebP atlas, with no live contexts for the grid. The preview renders one selected model; if WebGL is unavailable, it shows that character’s portrait. Regenerate with `cd frontend && node scripts/generate-character-portraits.mjs` after installing Playwright Chromium.
- The host sees a larger spiral portal, a closer arrival camera and characters dropping through the portal onto the plaza. Reduced motion disables the arrival camera and animation; the short authoritative lock can be skipped. Host WebGL fallback is a live position map. The phone lobby is a controller only: circular four-way pad, wave and high five. It does not render the host plaza.
- Host keeps player info and kick, QR, game selection, start and single-player practice overlay. No generated video or Flow dependency.
- Rendering quality is capped at 1.25 DPR and ~30 FPS. Context loss switches to fallback; resources disposed on unmount. Performance and model fidelity on physical low-end phones need manual verification.

## Tests
Backend room and WS tests cover entry lock, unique spawns, speed and axes validation, reach, cooldown, hit, boundaries, identity, reconnect, and phase isolation. Playwright uses one host and two mobile-size independent browser contexts; checks select/cancel/confirm, drag, shared positions, near/far high five and no stun, reconnect, round transition and return; also a no-WebGL context. Dedicated PR workflow uses actual Chromium SwiftShader, not recorded media. Existing selection E2E adapted for confirm.
