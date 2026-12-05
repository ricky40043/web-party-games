# Mobile portal assets

Place `portal-in-bg.mp4` and `portal-in-poster.jpg` here. The delivered ZIP was decoded locally: H.264, 360x640, 1.500 s, no audio; JPEG 360x640. Binary files are not committed yet. CSS runs underneath the video; video is revealed only on playing, hidden on error/stall, and skipped for saveData or reduced motion. Portrait uses the selected character ID.

## Manual acceptance (not yet executed)

- Select a character, cancel preview: previous ID remains; no JOIN.
- Confirm: portal appears for 1350 ms, portrait ID matches selection, no JOIN without explicit join intent.
- Double confirm / repeated join: at most one JOIN; cancel portal clears queued join and retains old selection.
- Block MP4 or poster: CSS remains visible and timer completes.
- Emulate reduced motion: immediate confirmation, no video.
- Reject join with wrong room/name: existing error and retry path remain.
- Host: existing server entryAt/entryEnd drives emergence, fall and landing; confirm alone must not produce host actor. Verify same ID in both screens.
- Change character in lobby: SET_APPEARANCE only; verify no new entry animation. Rejoin/reconnect: verify no replay.
- Exit during transition: timer cancelled on unmount; after joining controller route unchanged.

No joystick, music or character art changes. Do not merge before browser and actual phone verification.
