<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { mountHomeIntro } from '@/utils/homeIntro'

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
    failed => { musicError.value = failed })
})
function toggleMusic() { void controller?.toggleMusic() }
onBeforeUnmount(() => controller?.dispose())
</script>

<template>
  <div class="home-intro-layout">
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
</style>
