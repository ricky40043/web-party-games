/** Homepage-only media controller. No audio playback without a user gesture. */
type Connection = EventTarget & { effectiveType?: string; downlink?: number; saveData?: boolean }
const HD = '/home-intro/intro-1080.mp4'
const SD_WEBM = '/home-intro/intro-720.webm'
const SD_MP4 = '/home-intro/intro-720.mp4'
const LOAD_TIMEOUT = 8000

export function mountHomeIntro(
  video: HTMLVideoElement,
  audio: HTMLAudioElement,
  onVideo: (playing: boolean) => void,
  onMusic: (playing: boolean) => void,
  onMusicError: (failed: boolean) => void,
  staticDesktop = false,
) {
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
  const desktop = window.matchMedia('(min-width: 900px) and (min-aspect-ratio: 6/5)')
  const coarse = window.matchMedia('(pointer: coarse)')
  const staticMedia = window.matchMedia('(min-width: 900px) and (min-aspect-ratio: 6/5) and (pointer: fine)')
  const nav = navigator as Navigator & { connection?: Connection; userAgentData?: { mobile?: boolean } }
  const connection = nav.connection
  const eligible = () => desktop.matches && !coarse.matches && !nav.userAgentData?.mobile &&
    !/Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent) &&
    connection?.saveData === false && connection.effectiveType === '4g' &&
    Number.isFinite(connection.downlink) && (connection.downlink ?? 0) >= 10
  const sd = video.canPlayType('video/webm') ? [SD_WEBM, SD_MP4] : [SD_MP4]
  let candidates = eligible() ? [HD, ...sd] : [...sd]
  let index = 0
  let disposed = false
  let active = false
  let videoVersion = 0
  let musicVersion = 0
  let musicRequested = false
  let timer: number | undefined
  let cleanupAttempt: (() => void) | undefined
  const allowed = () => !disposed && !document.hidden && !preference.matches && !(staticDesktop && staticMedia.matches)
  const clearTimer = () => { if (timer !== undefined) window.clearTimeout(timer); timer = undefined }
  const stopVideo = () => {
    ++videoVersion
    active = false
    clearTimer()
    cleanupAttempt?.(); cleanupAttempt = undefined
    video.pause()
    onVideo(false)
    video.removeAttribute('src')
    video.querySelectorAll('source').forEach(source => source.remove())
    video.load()
  }
  const stopMusic = () => {
    ++musicVersion
    musicRequested = false
    audio.pause()
    try { audio.currentTime = 0 } catch { /* no loaded media */ }
    onMusic(false)
  }
  const startVideo = () => {
    if (!allowed() || active || index >= candidates.length) return
    const src = candidates[index]
    const version = ++videoVersion
    active = true
    const current = () => allowed() && active && version === videoVersion
    const fail = () => {
      if (!current()) return
      stopVideo()
      ++index
      startVideo()
    }
    const armTimer = () => {
      if (!current() || timer !== undefined) return
      timer = window.setTimeout(fail, LOAD_TIMEOUT)
    }
    const playing = () => {
      if (!current() || video.paused || video.readyState < 2) return
      const [width, height] = src === HD ? [1920, 1080] : [1280, 720]
      if (video.videoWidth !== width || video.videoHeight !== height) { fail(); return }
      clearTimer()
      onVideo(true)
    }
    const error = () => { if (video.error) fail() }
    video.addEventListener('error', error)
    video.addEventListener('playing', playing)
    video.addEventListener('waiting', armTimer)
    cleanupAttempt = () => {
      video.removeEventListener('error', error)
      video.removeEventListener('playing', playing)
      video.removeEventListener('waiting', armTimer)
    }
    video.muted = true
    video.defaultMuted = true
    video.src = src
    video.load()
    armTimer()
    void video.play().then(playing, fail)
  }
  // Downgrade only, never download a second quality in the background or auto-upgrade mid-visit.
  const onEligibility = () => {
    if (eligible() || !candidates.includes(HD)) return
    if (candidates[index] === HD) { stopVideo(); candidates = [...sd]; index = 0; startVideo() }
    else { candidates = candidates.slice(1); index = Math.max(0, index - 1) }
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
    if (!video.paused && video.readyState >= 2) audio.currentTime = video.currentTime
    try {
      // Must call play() directly within the click event, without awaiting anything first.
      await audio.play()
      if (disposed || version !== musicVersion) return
    } catch {
      if (!disposed && version === musicVersion) { stopMusic(); onMusicError(true) }
    }
  }
  const onAudioError = () => {
    if (!musicRequested) return
    stopMusic(); onMusicError(true)
  }
  const resumeVideo = () => { onEligibility(); startVideo() }
  const onStaticMediaChange = () => {
    if (staticDesktop && staticMedia.matches) stopVideo()
    else resumeVideo()
  }
  const onPreferenceChange = () => { if (preference.matches) stopVideo(); else resumeVideo() }
  const onVisibility = () => { if (document.hidden) { stopVideo(); stopMusic() } else resumeVideo() }
  const onPageHide = () => { stopVideo(); stopMusic() }
  audio.addEventListener('error', onAudioError)
  preference.addEventListener('change', onPreferenceChange)
  desktop.addEventListener('change', onEligibility)
  if (staticDesktop) staticMedia.addEventListener('change', onStaticMediaChange)
  coarse.addEventListener('change', onEligibility)
  connection?.addEventListener('change', onEligibility)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('pageshow', resumeVideo)
  startVideo()
  return {
    toggleMusic,
    dispose() {
      if (disposed) return
      disposed = true
      audio.removeEventListener('error', onAudioError)
      preference.removeEventListener('change', onPreferenceChange)
      desktop.removeEventListener('change', onEligibility)
      if (staticDesktop) staticMedia.removeEventListener('change', onStaticMediaChange)
      coarse.removeEventListener('change', onEligibility)
      connection?.removeEventListener('change', onEligibility)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', resumeVideo)
      stopVideo(); stopMusic()
      audio.removeAttribute('src')
      audio.querySelectorAll('source').forEach(source => source.remove())
      audio.load()
    },
  }
}
