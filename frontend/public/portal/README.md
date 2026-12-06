# Mobile portal assets

The committed portal-in-bg.mp4 matches the owner's attached MP4 exactly (Git blob 3dad6e9e97a6b08e5705533148555ee36029a5b6, 80,944 bytes, H.264 360x640, 1.500 s at 24 fps). Reuse it, no regeneration. Play at 0.75x to fill the 2 second absorption; CSS remains underneath on video failure. The actual selected preview cutout rotates two turns and shrinks to the center; portrait fallback uses same ID. No extra WebGL context.

Normal valid room: confirmation auto-queues JOIN; the socket is sent only after 2000ms absorption. Cancel clears queue. Invalid/missing room or disconnected: selection only, manual join remains available; server rejections retain existing retry UI. Reduced motion skips animation. Lobby appearance changes do not join or replay host arrival. Host renders exit at plaza center, flies to authoritative slot and lands; server coordinates and collision unchanged.

CI must verify two-screen timing, actual WebGL cutout, fallback, cancellation, one JOIN, and no replay; actual iPhone Safari not yet verified. Do not merge before review.
