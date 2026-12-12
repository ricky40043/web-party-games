<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { mountHomeIntro } from '@/utils/homeIntro'

// Desktop-only static artwork; false restores the previous intro playback.
const staticHero = import.meta.env.VITE_HOME_STATIC_HERO !== 'false'
  && !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  && !(navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile
const video = ref<HTMLVideoElement>()
const audio = ref<HTMLAudioElement>()
const videoPlaying = ref(false)
const musicPlaying = ref(false)
const musicError = ref(false)
let controller: ReturnType<typeof mountHomeIntro> | undefined
onMounted(() => {
  if (!video.value || !audio.value) return
  controller = mountHomeIntro(video.value, audio.value,
    playing => { videoPlaying.value = playing },
    playing => { musicPlaying.value = playing },
    failed => { musicError.value = failed }, staticHero)
})
function toggleMusic() { void controller?.toggleMusic() }
onBeforeUnmount(() => controller?.dispose())
</script>

<template>
  <div class="home-intro-layout" :class="{ 'static-hero': staticHero }">
    <div data-testid="home-intro-stage" class="home-intro-stage" aria-hidden="true">
      <img class="home-intro-poster" src="/home-intro/poster.jpg" alt="" fetchpriority="high" />
      <video ref="video" data-testid="home-intro-video" class="home-intro-video" :class="{ 'is-playing': videoPlaying }"
        muted autoplay loop playsinline preload="none" poster="/home-intro/poster.jpg" disablepictureinpicture />
    </div>
    <audio ref="audio" data-testid="home-intro-audio" preload="none" loop>
      <source src="/home-intro/portal-party.ogg" type="audio/ogg; codecs=opus" />
      <source src="/home-intro/portal-party.mp3" type="audio/mpeg" />
    </audio>
    <slot :music-playing="musicPlaying" :music-error="musicError" :toggle-music="toggleMusic" />
  </div>
</template>

<style scoped>
.home-intro-layout { height: 100%; overflow-y: auto; background: #11192a; }
.home-intro-stage { position: relative; width: 100%; aspect-ratio: 16 / 9; overflow: hidden; background: #11192a; }
.home-intro-poster, .home-intro-video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.home-intro-video { opacity: 0; }
.home-intro-video.is-playing { opacity: 1; }

@media (min-width: 900px) and (min-aspect-ratio: 6/5) {
  .home-intro-layout {
    display: grid;
    grid-template: "panel stage" minmax(0, 1fr) / clamp(19rem, 29vw, 25rem) minmax(0, 1fr);
    overflow: hidden;
  }
  .home-intro-stage { grid-area: stage; height: 100%; aspect-ratio: auto; }
  .home-intro-poster, .home-intro-video { object-fit: cover; object-position: center; }
}
@media (prefers-reduced-motion: reduce) { .home-intro-video { display: none; } }
/* Desktop-only dark navy / gold game launcher. Legacy mobile UI remains unchanged. */
@media (min-width: 900px) and (min-aspect-ratio: 6/5) and (pointer: fine) {
  .home-intro-layout.static-hero { display:grid; grid-template:'hero' minmax(0,1fr)/minmax(0,1fr); position:relative; isolation:isolate; min-height:100%; background:#09192b; }
  .static-hero .home-intro-stage { grid-area:hero; width:100%; height:100%; min-height:0; background:#101c36 url('/home-intro/party-home-hero.webp') 62% center/cover no-repeat; }
  .static-hero .home-intro-stage::after { content:''; position:absolute; inset:0; background:linear-gradient(90deg,#071725 0%,#09192bed 21%,#0a192bc9 30%,#0a192b55 39%,transparent 52%); pointer-events:none; }
  .static-hero .home-intro-poster,.static-hero .home-intro-video { display:none; }
  .static-hero :deep(.home-panel) { grid-area:hero; z-index:1; align-self:stretch; width:min(40vw,550px); max-width:100%; border:0; box-shadow:none; background:transparent; overflow-y:auto; }
  .static-hero :deep(.home-content) { display:flex; flex-direction:column; justify-content:center; min-height:100%; max-width:550px; padding:clamp(26px,4.6vh,50px) clamp(25px,3.3vw,57px); margin:0; }
  .static-hero :deep(.home-heading h1) { font-family:'Noto Serif TC','Noto Serif CJK TC','Songti TC','PMingLiU',serif; font-size:clamp(2.05rem,3.6vw,3.95rem); font-weight:700; line-height:1.19; white-space:nowrap; letter-spacing:-.055em; color:#ffedc4; -webkit-text-stroke:0; text-shadow:0 2px 1px #8a643f,0 4px 15px #0007; margin:.7rem 0 0; }
  .static-hero :deep(.home-kicker) { display:flex; align-items:center; gap:.65rem; transform:none; background:transparent; border:0; padding:0; box-shadow:none; color:#f4deb4; font-family:Georgia,serif; letter-spacing:.24em; font-size:clamp(.62rem,.85vw,.87rem); font-weight:600; white-space:nowrap; }
  .static-hero :deep(.home-kicker)::before { content:' '; flex:0 0 28px; height:25px; background:#f2d39b; clip-path:polygon(0 22%,27% 45%,50% 0,73% 45%,100% 22%,84% 82%,16% 82%,0 22%,16% 91%,84% 91%,84% 100%,16% 100%,16% 91%); }
  .static-hero :deep(.home-kicker)::after { content:''; flex:1; height:1px; background:linear-gradient(90deg,#d4b78370,transparent); }
  .static-hero :deep(.home-description) { font-size:clamp(.82rem,1.2vw,1.12rem); font-weight:500; margin:.5rem 0 0; color:#f1eee8; letter-spacing:.035em; }
  .static-hero :deep(.home-meta) { display:flex; align-items:center; justify-content:center; gap:.55rem; background:none; border:0; box-shadow:none; border-radius:0; color:#f3d8a1; padding:.3rem 0; margin:.65rem 0 0; font-size:clamp(.75rem,1.1vw,1rem); font-weight:600; letter-spacing:.035em; white-space:nowrap; }
  .static-hero :deep(.home-meta)::before,.static-hero :deep(.home-meta)::after { content:'❧'; font-size:1.55rem; line-height:1; color:#d9b876; transform:rotate(45deg); }
  .static-hero :deep(.home-meta)::after { transform:scaleX(-1) rotate(45deg); }
  .static-hero :deep(.home-section),.static-hero :deep(.home-footer) { margin:0; border:0; border-radius:0; background:transparent; box-shadow:none; padding:0; }
  .static-hero :deep(.home-section) { position:relative; display:grid; gap:.65rem; margin-top:clamp(18px,3vh,30px); padding-top:clamp(17px,2.8vh,26px); border-top:1px solid #d8b57b55; }
  .static-hero :deep(.home-section[aria-labelledby='home-join-title'])::before { content:'✦'; position:absolute; top:-.65em; left:calc(50% - .5em); color:#f3d39a; background:#0c1b30; padding:0 .2em; font-size:1.05rem; line-height:1.3; }
  .static-hero :deep(.home-section h2) { display:flex; align-items:center; gap:.7rem; margin:0; font-size:clamp(1.04rem,1.65vw,1.46rem); font-weight:600; color:#fff0d1; letter-spacing:.035em; }
  .static-hero :deep(.home-num) { display:none; }
  .static-hero :deep(.home-gold-icon) { display:inline-flex; width:29px; height:29px; color:#f1ce90; flex-shrink:0; }
  .static-hero :deep(.home-section p) { font-size:.75rem; color:#bfc8d6; }
  .static-hero :deep(.home-section .home-helper) { display:none; }
  .static-hero :deep(.home-code-row) { display:flex; align-items:center; gap:.7rem; }
  .static-hero :deep(.home-code) { width:min(100%,15rem); flex:1; }
  .static-hero :deep(.home-code [aria-hidden='true']) { gap:.5rem; }
  .static-hero :deep(.home-code [aria-hidden='true'] > div) { height:48px; aspect-ratio:auto; border:1px solid #c0c9d28c; border-radius:8px; background:#0b1626a0; box-shadow:inset 0 1px 4px #0003; }
  .static-hero :deep(.home-actions) { display:grid; grid-template-columns:1fr; gap:.5rem; }
  .static-hero :deep(.home-action),.static-hero :deep(.home-field) { min-height:45px; border:1px solid #bba57c; border-radius:10px; box-shadow:none; font-weight:600; letter-spacing:.035em; }
  .static-hero :deep(.home-action) { transition:background-color .15s,filter .15s,transform .12s; }
  .static-hero :deep(.home-action)::after { display:none; }
  .static-hero :deep(.home-action-primary) { --top:#ffe5a5; --base:#e7aa54; color:#2d1c0b; border-color:#f7d39a; font-size:1.05rem; box-shadow:inset 0 1px 0 #fff8,0 4px 12px #0002; }
  .static-hero :deep(.home-action-primary:disabled) { opacity:.75; filter:saturate(.7); box-shadow:none; }
  .static-hero :deep(.home-action-secondary) { --top:#17273c; --base:#0c1b2e; color:#f5dfb6; border-color:#d3b87b; }
  .static-hero :deep(.home-field) { min-height:35px; border-color:#8290a64d; background:#0b1727a8; font-size:.78rem; font-weight:400; color:#fff; }
  .static-hero :deep(.home-field)::placeholder { color:#b7bfcd; }
  .static-hero :deep(.home-footer) { display:flex; align-items:center; justify-content:space-between; gap:.7rem; margin-top:clamp(16px,3vh,28px); }
  .static-hero :deep(.home-footer .home-action) { min-height:32px; font-size:.82rem; padding:.3rem 0; border:0; background:transparent; color:#f6e7cc; text-align:left; width:auto; }
  .static-hero :deep(.home-footer .home-action:last-of-type) { text-align:right; color:#d6c9b6; }
  .static-hero :deep(.home-music-error) { font-size:.72rem; }
}
@media (min-width: 900px) and (min-aspect-ratio: 6/5) and (pointer: fine) and (max-height:740px) {
  .static-hero :deep(.home-content) { justify-content:flex-start; padding-top:20px; padding-bottom:20px; }
  .static-hero :deep(.home-section) { margin-top:14px; padding-top:14px; gap:.45rem; }
  .static-hero :deep(.home-footer) { margin-top:12px; }
}
@media (min-width: 900px) and (min-aspect-ratio: 6/5) and (pointer: fine) {
 .static-hero :deep(.home-section[aria-labelledby='home-join-title']) { grid-template-columns:minmax(0,1fr) 48px; }
 .static-hero :deep(.home-section[aria-labelledby='home-join-title'] h2) { grid-column:1/-1; grid-row:1; }
 .static-hero :deep(.home-section[aria-labelledby='home-join-title'] .home-code) { grid-column:1; grid-row:2; width:100%; }
 .static-hero :deep(.home-section[aria-labelledby='home-join-title'] .home-actions) { display:contents; }
 .static-hero :deep([data-testid='join-room']) { grid-column:1/-1; grid-row:3; width:100%; position:relative; }
 .static-hero :deep([data-testid='join-room'])::before { content:'›'; position:absolute; right:15px; top:50%; transform:translateY(-54%); font-size:1.65rem; }
 .static-hero :deep([data-testid='open-scanner']) { grid-column:2; grid-row:2; align-self:center; width:48px; height:48px; min-height:0; display:grid; place-items:center; border-color:#adbbc46b; padding:0; background:#102038a0; }
 .static-hero :deep(.home-qr-label) { display:none; }
 .static-hero :deep(.home-qr-icon) { display:inline-flex; width:23px; height:23px; }
 .static-hero :deep(.home-footer .home-action[data-testid='open-practice'])::before { content:'›'; float:right; margin-left:.65rem; color:#e4c38a; }
}
@media (min-width: 900px) and (min-aspect-ratio: 6/5) and (pointer: fine) {
 .static-hero :deep(.home-host-original) { display:none; }
 .static-hero :deep(.home-host-gold) { display:inline; }
}

@media (min-width: 900px) and (min-aspect-ratio: 6/5) and (pointer: fine) {
  .static-hero :deep(.home-copy-original) { display:none; }
  .static-hero :deep(.home-copy-gold) { display:inline; }
}


/* Keep the original media sources; crop only the portrait-phone display. */
@media (max-width: 600px) and (orientation: portrait) {
  .home-intro-stage { aspect-ratio: 2.35 / 1; max-height: 27vh; max-height: 27svh; }
  .home-intro-poster, .home-intro-video { object-fit: cover; object-position: center; }
}
</style>
