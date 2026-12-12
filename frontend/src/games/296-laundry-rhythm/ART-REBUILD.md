# #296 art rebuild

This version actually includes the two original GLBs and the privacy-reviewed photo derivative in public/game-assets/laundry-296. Source SHA-256 and licenses verified against Drive manifest; no Drive permissions changed. A processed JPEG copy was placed in the same Drive folder as an intermediate transfer, not the original. The complete room is scaled and opened at the front, the middle washer bank moved rearward, the high-detail hero washer is placed centrally, and the photo is depth-tested behind real props. Existing PBR foreground floor and studio HDRI are reused. Characters face the audience and are spaced to leave the hero visible. No changes to judgment, chart, protocol, game duration, or #297.

## Acceptance

Original file hashes and derivative are checked by the dedicated asset test. Existing practice test captures eight-player stage and controller. Additional network test runs real host and independent phone contexts via Go backend. Results require actual CI completion; no claim of physical iPhone validation or concept-art parity.

## v4 iteration after first screenshot
The first screenshot exposed a large blurred photo, cluttered center, and tiny practice ring. Reuse the real room and machine; reduce photo to a small wood-wall inset, clear the center machine bank, reuse imported plants/lamps, add existing PBR wood stage/ceiling and explicit HDRI on reflective surfaces. Short/wide controller panel now uses side-by-side layout while portrait remains vertical. Real-room test uses actual Join button (prior test incorrectly stopped at character confirmation instead of joining). No changes to game logic or #297. Visual and performance review pending actual CI.
