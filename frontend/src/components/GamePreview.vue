<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { catalogById } from '@/catalog'
import { coverUrl, previewUrl, gameMedia } from '@/media'
import ControllerIcon from './ControllerIcon.vue'
import GameCover from './GameCover.vue'

/**
 * 玩法動畫：有實際遊戲畫面錄下來的預覽就循環播放；
 * 沒有影片時清楚標示待錄製，不把封面動畫當成玩法示範。
 */
const props = withDefaults(defineProps<{ id: string; showController?: boolean }>(), { showController: true })
const meta = computed(() => catalogById[props.id])
const media = computed(() => gameMedia(props.id))
const video = computed(() => previewUrl(props.id))
const poster = computed(() => coverUrl(props.id) ?? undefined)
const failed = ref(false)
watch(
  () => props.id,
  () => (failed.value = false),
)
</script>

<template>
  <div class="relative aspect-video w-full overflow-hidden rounded-3xl bg-black shadow-[0_18px_40px_rgba(0,0,0,0.5)]" data-testid="game-preview">
    <video
      v-if="video && !failed"
      :key="video"
      :src="video"
      :poster="poster"
      class="h-full w-full object-contain"
      data-testid="game-preview-video"
      preload="metadata"
      autoplay
      muted
      loop
      playsinline
      @error="failed = true"
    />
    <GameCover v-else :id="id" class="!rounded-none !shadow-none" />
    <div class="absolute left-[3%] top-[4%] rounded-lg bg-black/70 px-2 py-1 text-xs font-bold text-white" data-testid="preview-status">
      {{ video && !failed ? (media.preview3D ? '實際 3D 玩法示範' : '實際遊戲預覽・待更新') : (media.is3D ? '3D 玩法影片待錄製' : '3D 場景待改造') }}
    </div>
    <div v-if="showController && meta" class="absolute bottom-[4%] right-[3%] rounded-2xl bg-black/55 px-3 pb-2 pt-3 backdrop-blur">
      <ControllerIcon :type="meta.controllerType" animate />
    </div>
  </div>
</template>
