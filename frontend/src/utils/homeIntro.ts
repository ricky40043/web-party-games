/** Homepage-only media controller. No audio playback without a user gesture. */
export function mountHomeIntro(
  video: HTMLVideoElement,
  audio: HTMLAudioElement,
  onVideo: (playing: boolean) => void,
  onMusic: (playing: boolean) => void,
  onMusicError: (failed: boolean) => void,
) {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
  let disposed = false
  let videoVersion = 0
  let musicVersion = 0
  let musicRequested = false
  let videoFailed = false
  const stopVideo = () => {
    ++videoVersion
    video.pause()
    onVideo(false)
  }
  const stopMusic = () => {
    ++musicVersion
    musicRequested = false
    audio.pause()
    try { audio.currentTime = 0 } catch { /* no loaded media */ }
    onMusic(false)
  }
  const failVideo = () => {
    videoFailed = true
    stopVideo()
  }
  const startVideo = async () => {
    if (disposed || document.hidden || preference.matches || videoFailed) return
    const version = ++videoVersion
    // Sources are attached only when motion is allowed; no reduced-motion video download.
    if (!video.querySelector('source')) {
      for (const [src, type] of [['/home-intro/intro.webm', 'video/webm'], ['/home-intro/intro.mp4', 'video/mp4']]) {
        const source = document.createElement('source')
        source.src = src
        source.type = type
        video.append(source)
      }
      video.load()
    }
    video.muted = true
    video.defaultMuted = true
    try {
      await video.play()
      if (disposed || version !== videoVersion) return
      onVideo(true)
    } catch {
      if (!disposed && version === videoVersion) failVideo()
    }
  }
  const toggleMusic = async () => {
    if (disposed || document.hidden) return
    if (musicRequested) { stopMusic(); return }
    const version = ++musicVersion
    musicRequested = true
    onMusicError(false)
    onMusic(true)
    audio.loop = true
    audio.volume = 0.65
    try {
      // Must call play() directly within the click event, without awaiting anything first.
      await audio.play()
      if (disposed || version !== musicVersion) return
    } catch {
      if (!disposed && version === musicVersion) {
        stopMusic()
        onMusicError(true)
      }
    }
  }
  const onAudioError = () => {
    if (!musicRequested) return
    stopMusic()
    onMusicError(true)
  }
  const onPreferenceChange = () => {
    if (preference.matches) stopVideo()
    else void startVideo()
  }
  const onVisibility = () => {
    if (document.hidden) { stopVideo(); stopMusic() }
    else void startVideo()
  }
  const onPageHide = () => { stopVideo(); stopMusic() }
  const onPageShow = () => { void startVideo() }
  video.addEventListener('error', failVideo)
  audio.addEventListener('error', onAudioError)
  preference.addEventListener('change', onPreferenceChange)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', onPageShow)
  void startVideo()
  return {
    toggleMusic,
    dispose() {
      if (disposed) return
      disposed = true
      video.removeEventListener('error', failVideo)
      audio.removeEventListener('error', onAudioError)
      preference.removeEventListener('change', onPreferenceChange)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
      stopVideo(); stopMusic()
      // Release media buffers and prevent pending downloads on route unmount.
      for (const media of [video, audio]) {
        media.removeAttribute('src')
        media.querySelectorAll('source').forEach(source => source.remove())
        media.load()
      }
    },
  }
}
