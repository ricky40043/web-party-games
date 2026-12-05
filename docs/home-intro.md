# Homepage intro media
- The 48-second silent background uses Google Flow clips generated for this
  project. The snowy scene was excluded and replaced by an existing portal
  transition. Only the edited output and its poster are in this repository.
- Portal Party is the original instrumental composed for the homepage. It is
  not drawn from the rhythm game's song library and is not embedded in the video.
- The homepage autoplays the video inline and muted where supported; the user
  can opt in to an independent music loop. Reduced motion and video playback
  failure keep the poster in place. Navigation away and backgrounding stop
  playback. Returning to the tab does not restart music automatically.
- With the normal app running, use
  `cd frontend && BASE=http://localhost:8082 npm run e2e -- home-intro.spec.ts`
  for desktop/mobile Chromium coverage. Physical phones are a separate check.
