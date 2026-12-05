# Shared-game Vivi pilot (not a production release)

Previous PR #85 is merged. Its actual source acquisition verified CC0 Vivi, 18,089,136 bytes, 25,834 triangles, no clips. Static inventory 50 direct + 182 shared-stage + 63 manual review. 001/295 passed with old GLBs, not Vivi.

This new isolated PR creates actual skeletal pilot clips from the pinned VRM0 humanoid map (ten authored test motions, not motion capture), simplifies mesh and reduces textures, checks existing 5 MiB / 20k triangle / ten clip gates, then overlays **every existing character ID** with the same Vivi file in a disposable CI checkout. This exercises the common loader used by the 232 statically identified games without changing production roster, source manifest or game rules. It deliberately does not pretend one model is 148 or 150 unique models. No merge/deploy. No production asset publication. CC0 candidate artifact only.

VRM0 front -Z. Standard GLTF conversion loses VRM-specific MToon/spring-bone behavior; visual review is mandatory. Generated rotations are skeletal, not proof of professional animation or correct feet/hand contact. No budget relaxation. Fail closed on source, rig, optimizer, or model gates. The workflow tests actual 001 and 295 with the pilot and requires real GLB fetch, WebGL and selected actor IDs; it does not prove the other 230 games or all ten animations in gameplay. The 63 unmatched routes are untouched. Distinct models, full motion review, portraits and actual device tests remain open.

Local: use a disposable checkout and Node 22/Python 3; follow the workflow steps with PARTY_DISPOSABLE_CHECKOUT=yes for the overlay. Do not commit generated manifest or assets from the pilot checkout.
