<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { catalogById } from '@/catalog'
import { coverUrl, previewUrl } from '@/media'
import ControllerIcon from './ControllerIcon.vue'
import GameCover from './GameCover.vue'

/**
 * 玩法動畫：有實際遊戲畫面錄下來的預覽就循環播放；
 * 沒有的話播產生的立體封面動畫。右下角同時示範手機要怎麼操作。
 */
const props = withDefaults(defineProps<{ id: string; showController?: boolean }>(), { showController: true })
const meta = computed(() => catalogById[props.id])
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
      class="h-full w-full object-cover"
      autoplay
      muted
      loop
      playsinline
      @error="failed = true"
    />
    <GameCover v-else :id="id" animated class="!rounded-none !shadow-none" />
    <div v-if="showController && meta" class="absolute bottom-[4%] right-[3%] rounded-2xl bg-black/55 px-3 pb-2 pt-3 backdrop-blur">
      <ControllerIcon :type="meta.controllerType" animate />
    </div>
  </div>
</template>
