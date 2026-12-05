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
onBeforeUnmount(() => controller?.dispose())
</script>

<template>
  <div class="home-intro-backdrop" aria-hidden="true">
    <img class="home-intro-poster" src="/home-intro/poster.jpg" alt="" fetchpriority="high" />
    <video ref="video" data-testid="home-intro-video" class="home-intro-video" :class="{ 'is-playing': videoPlaying }"
      muted autoplay loop playsinline preload="none" poster="/home-intro/poster.jpg" disablepictureinpicture />
    <div class="home-intro-shade" />
  </div>
  <audio ref="audio" data-testid="home-intro-audio" preload="none" loop>
    <source src="/home-intro/portal-party.ogg" type="audio/ogg; codecs=opus" />
    <source src="/home-intro/portal-party.mp3" type="audio/mpeg" />
  </audio>
  <div class="home-intro-music">
    <button type="button" data-testid="home-intro-music-toggle" :aria-pressed="musicPlaying" @click="controller?.toggleMusic()">
      {{ musicPlaying ? '🔊 關閉音樂' : '🔇 開啟音樂' }}
    </button>
    <p v-if="musicError" role="status">音樂無法播放，仍可正常遊玩。</p>
  </div>
</template>

<style scoped>
.home-intro-backdrop { position: fixed; inset: 0; overflow: hidden; pointer-events: none; background: #12142b; }
.home-intro-poster, .home-intro-video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 72% center; }
.home-intro-video { opacity: 0; }
.home-intro-video.is-playing { opacity: 1; }
.home-intro-shade { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(13,17,37,.86),rgba(13,17,37,.45) 55%,rgba(13,17,37,.30)),linear-gradient(0deg, rgba(13,17,37,.45),transparent 70%); }
.home-intro-music { position: absolute; z-index: 20; top: max(0.75rem,env(safe-area-inset-top)); right: max(0.75rem,env(safe-area-inset-right)); display: flex; flex-direction: column; align-items: flex-end; max-width: calc(100% - 1.5rem); }
.home-intro-music button { border: 1px solid rgba(255,255,255,.48); border-radius: 999px; padding: .55rem .9rem; background: rgba(13,17,37,.85); color: white; font-size: .875rem; min-height: 44px; }
.home-intro-music button:focus-visible { outline: 2px solid #f9dc69; outline-offset: 3px; }
.home-intro-music p { margin-top: .25rem; color: white; background: #12142b; padding: .25rem .5rem; font-size: .75rem; }
@media (prefers-reduced-motion: reduce) { .home-intro-video { display: none; } }
</style>
