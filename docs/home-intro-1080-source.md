# Web Party Games: 1080p homepage intro

Release candidate: `home-intro-1080.mp4`. Intended path: `frontend/public/home-intro/intro-1080.mp4`. Add it as a new path; existing 360p MP4/WebM, poster and Portal Party music are unchanged. Source clips were rendered with Flow Omni 1.2 at 720p, then upscaled within Flow to 1920×1080; not native 1080p. The release candidate is H.264/yuv420p, 24 fps, 48 s, silent, fast-start, with a 0.75 s closing dissolve. The preview MP4 is the asset, not a placeholder.

## Timeline
- 0–9: party island.
- 9–18: obstacle race.
- 18–27.5: carnival hammer challenge.
- 27.5–29.5: empty rainbow portal from the approved party-island take, following the current public cut. Snowball scene was generated for private review but is not included (existing public cut removed it).
- 29.5–39: boomerang challenge.
- 39–48: neon music festival; last 0.75 s dissolves back to the first frame.

## Verified Flow sources
- 01 https://flow.google.com/project/5e7b0a57-e1e5-4996-b8cf-bf5ad42e868a/edit/ddb0ea98-c031-464d-8936-1b22da846f13
- 02 https://flow.google.com/project/5e7b0a57-e1e5-4996-b8cf-bf5ad42e868a/edit/a31d1f45-76cc-4f80-b446-f4314656fd2c
- 03 https://flow.google.com/project/5e7b0a57-e1e5-4996-b8cf-bf5ad42e868a/edit/d9dbebd2-40a4-46db-99a3-bc4f2f4e6665
- 05 https://flow.google.com/project/5e7b0a57-e1e5-4996-b8cf-bf5ad42e868a/edit/5d138621-0fab-4eac-9e16-70cb1f4e611e
- 06 https://flow.google.com/project/5e7b0a57-e1e5-4996-b8cf-bf5ad42e868a/edit/40e1343a-2f55-463a-985e-30f7c549a6ae

## Web delivery encoding

The approved master is retained separately. For web delivery, the MP4 is re-encoded to H.264/yuv420p/fast start, silent, 1920×1080 at 24 fps for exactly 48 s (1,152 frames), 10,725,956 bytes. Delivery SHA-256: `28c9c136dbaf67adb643d2440a5f549371f3405099a8cb9d1aa09c5501694aad`. Any SHA printed above describes the higher bitrate master, not this web-file encode.
