<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { catalogById } from '@/catalog'
import { coverUrl, gameMedia, previewSources } from '@/media'
import ControllerIcon from './ControllerIcon.vue'
import GameCover from './GameCover.vue'

const props = withDefaults(defineProps<{ id: string; showController?: boolean }>(), { showController: true })
const meta = computed(() => catalogById[props.id])
const media = computed(() => gameMedia(props.id))
const sources = computed(() => previewSources(props.id))
const poster = computed(() => coverUrl(props.id) ?? undefined)
const sourceIndex = ref(0)
const source = computed(() => sources.value[sourceIndex.value])
const root = ref<HTMLElement>()
const element = ref<HTMLVideoElement>()
const inView = ref(false)
const pageVisible = ref(!document.hidden)
const active = computed(() => inView.value && pageVisible.value)
const message = computed(() => {
  if (source.value) return media.value.preview3D ? '實際 3D 玩法示範' : '實際遊戲預覽・待更新'
  if (sources.value.length) return '玩法影片載入或播放失敗'
  return media.value.is3D ? '3D 玩法影片待錄製' : '3D 場景待改造'
})

watch(() => props.id, () => { sourceIndex.value = 0 }, { flush: 'sync' })
const updatePageVisibility = () => { pageVisible.value = !document.hidden }
let observer: IntersectionObserver | undefined
onMounted(() => {
  document.addEventListener('visibilitychange', updatePageVisibility)
  if (!root.value || !('IntersectionObserver' in window)) {
    inView.value = true
    return
  }
  observer = new IntersectionObserver(([entry]) => { inView.value = entry.isIntersecting })
  observer.observe(root.value)
})
onUnmounted(() => {
  observer?.disconnect()
  document.removeEventListener('visibilitychange', updatePageVisibility)
})

watch(element, (video, _, onCleanup) => {
  if (!video || !source.value) return
  const mediaElement = video
  const { url, format } = source.value
  const gameId = props.id
  const started = performance.now()
  let waitingSince: number | undefined
  let waitEvents = 0
  let stallEvents = 0
  let interruptions = 0
  let waitingMs = 0
  let loadMs: number | undefined
  let firstPlayMs: number | undefined

  function report(event: string) {
    const quality = mediaElement.getVideoPlaybackQuality?.()
    const transfer = performance.getEntriesByName(mediaElement.currentSrc, 'resource').at(-1) as PerformanceResourceTiming | undefined
    root.value?.dispatchEvent(new CustomEvent('game-preview-diagnostics', {
      bubbles: true,
      detail: {
        gameId, format, event, loadMs, firstPlayMs, waitEvents, stallEvents, interruptions,
        waitingMs: Math.round(waitingMs + (waitingSince === undefined ? 0 : performance.now() - waitingSince)),
        totalVideoFrames: quality?.totalVideoFrames ?? null,
        droppedVideoFrames: quality?.droppedVideoFrames ?? null,
        downloadMs: transfer?.duration,
        transferBytes: transfer?.transferSize,
        errorCode: mediaElement.error?.code ?? null,
      },
    }))
  }

  const handlers = {
    loadeddata() {
      loadMs = Math.round(performance.now() - started)
      report('loadeddata')
    },
    playing() {
      firstPlayMs ??= Math.round(performance.now() - started)
      if (waitingSince !== undefined) waitingMs += performance.now() - waitingSince
      waitingSince = undefined
      report('playing')
    },
    waiting() {
      waitEvents++
      if (firstPlayMs !== undefined && waitingSince === undefined) interruptions++
      waitingSince ??= performance.now()
      report('waiting')
    },
    stalled() {
      stallEvents++
      report('stalled')
    },
    pause() {
      if (firstPlayMs !== undefined && active.value && source.value?.url === url) {
        interruptions++
        report('pause')
      }
    },
    error() {
      report('error')
      if (source.value?.url === url) sourceIndex.value++
    },
  }
  for (const [name, handler] of Object.entries(handlers)) video.addEventListener(name, handler)
  const timer = window.setInterval(() => report('sample'), 2000)

  onCleanup(() => {
    report('release')
    window.clearInterval(timer)
    for (const [name, handler] of Object.entries(handlers)) video.removeEventListener(name, handler)
    video.pause()
    video.removeAttribute('src')
    video.load()
  })
}, { flush: 'post' })
</script>

<template>
  <div ref="root" class="relative aspect-video w-full overflow-hidden rounded-3xl bg-black shadow-[0_18px_40px_rgba(0,0,0,0.5)]" data-testid="game-preview">
    <video
      v-if="active && source"
      :key="source.url"
      ref="element"
      :src="source.url"
      :poster="poster"
      class="h-full w-full object-contain"
      data-testid="game-preview-video"
      preload="auto"
      autoplay
      muted
      loop
      playsinline
    />
    <GameCover v-else :id="id" class="!rounded-none !shadow-none" />
    <div class="absolute left-[3%] top-[4%] rounded-lg bg-black/70 px-2 py-1 text-xs font-bold text-white" data-testid="preview-status">
      {{ message }}
    </div>
    <div v-if="showController && meta" class="absolute bottom-[4%] right-[3%] rounded-2xl bg-black/55 px-3 pb-2 pt-3 backdrop-blur">
      <ControllerIcon :type="meta.controllerType" :animate="active" />
    </div>
  </div>
</template>
