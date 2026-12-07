# Web Party Games — 720p homepage fallback
Downloaded the five used shots from Google Flow using each asset's **720p original size** option. No new generation or credits. Same takes and 48-second timeline as merged PR #112, including a clean 2-second rainbow portal transition and 0.75-second closing dissolve. The excluded snowball candidate is not included. No audio: continue to play Portal Party separately and only when requested.
 
- `intro-720.mp4`: H.264/fast start, 1280×720, 24 fps, 48 seconds.
- `intro-720.webm`: VP9, 1280×720, 24 fps, 48 seconds.
- Install under `frontend/public/home-intro/`. Leave `intro-1080.mp4`, poster and music unchanged.
- Publish SHA-256 checksums are in this package. Use the existing `Homepage intro playback` CI and test that 1080p plays on eligible fast desktops, 720p alone is requested on mobile/slow/Save-Data/unknown, HD failures fall back to 720p, and all-video failure/reduced motion shows the poster. 

## Asset hashes

```text
8086fe07c15107853ec21cd7f197d52e238971f239ea1cbf04e4ca0167abd43f  intro-720.mp4
ba3f4b1376e661ecb73fbc728db2d5d3fe12ed499a6e7aba8464f6855ee213d7  intro-720.webm
```

Legacy 360p files are retained for older cached clients; the new controller never selects them.
