# 3D lobby / portal plaza

Based on the existing 148-character catalog; no new assets or IP. No homepage, media, music, game registry or local practice implementation changes.

## Protocol
- Full room snapshots contain lobby revision and poses. LOBBY_STATE contains only room ID, revision and complete poses. Client discards older revisions and other-room messages.
- LOBBY_INPUT is separate from GAME_INPUT: move with normalized x/z, slap, wave, skip. No target ID, position, damage or score accepted from clients.
- Room lock validates authenticated player, room phase, input frequency, finite axes, speed, arena bounds, 1.85-unit contact reach, 750 ms action cooldown and 350 ms hit pause. Entry locks controls for 2.2 s plus stagger; skip settles the same entry for all viewers.
- Rejoin keeps server pose and player ID; resumed player omits the rest of their own entry presentation. Late joins during a round get a persistent pose without an entry replay. Existing room ready/start rules are unchanged.
- Room phase gates inputs; no periodic movement survives a release/disconnect or enters the game engine. Position is server-owned; local render interpolates.

## Rendering
- CharacterPicker opens a confirmation dialog using the actual PartyCharacter class. Cancel leaves selected ID unchanged. One selected model rendered; bounded cache of up to 8 actually-rendered portraits. If no WebGL and no cached portrait, name + emoji fallback.
- CharacterScene is shared by host and phones, with procedural portal, fall, dust, ready ring, nameplate and same avatar rig. Reduced-motion skips the entry visuals; the short authoritative lock can be skipped. Fallback plaza is a live position map, not a video.
- Host keeps player info and kick, QR, game selection, start and single-player practice overlay. No generated video or Flow dependency.
- Rendering quality is capped at 1.25 DPR and ~30 FPS. Context loss switches to fallback; resources disposed on unmount. Performance and model fidelity on physical low-end phones need manual verification.

## Tests
Backend room and WS tests cover entry lock, unique spawns, speed and axes validation, reach, cooldown, hit, boundaries, identity, reconnect, and phase isolation. Playwright uses one host and two mobile-size independent browser contexts; checks select/cancel/confirm, drag, shared positions, near/far contact, reconnect, round transition and return; also a no-WebGL context. Dedicated PR workflow uses actual Chromium SwiftShader, not recorded media. Existing selection E2E adapted for confirm. Local environment cannot resolve GitHub or install dependencies; execution status must be read from CI, not inferred from source.
