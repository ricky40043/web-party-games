<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { catalogById } from '@/catalog'
import { coverUrl, gameMedia, themeOf } from '@/media'

/**
 * 遊戲封面（16:9）。已改成 3D 的遊戲用實際遊戲畫面擷取的封面；
 * 還沒有封面的遊戲用分類配色＋縮圖產生一張立體感的封面。
 * tilt：滑鼠移過去時卡片跟著傾斜，做出立體感。
 */
const props = withDefaults(defineProps<{ id: string; tilt?: boolean; showName?: boolean; animated?: boolean }>(), {
  tilt: false,
  showName: false,
  animated: false,
})

const meta = computed(() => catalogById[props.id])
const media = computed(() => gameMedia(props.id))
const src = computed(() => coverUrl(props.id))
const imgFailed = ref(false)
watch(src, () => { imgFailed.value = false })
const theme = computed(() => themeOf(meta.value?.category ?? ''))

const rx = ref(0)
const ry = ref(0)
function onMove(e: PointerEvent) {
  if (!props.tilt) return
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  ry.value = ((e.clientX - r.left) / r.width - 0.5) * 16
  rx.value = -((e.clientY - r.top) / r.height - 0.5) * 12
}
function onLeave() {
  rx.value = 0
  ry.value = 0
}
const transform = computed(() => (props.tilt ? `perspective(700px) rotateX(${rx.value}deg) rotateY(${ry.value}deg)` : undefined))
</script>

<template>
  <div
    class="cover relative aspect-video w-full overflow-hidden rounded-2xl shadow-[0_10px_24px_rgba(0,0,0,0.45)] transition-transform duration-150 ease-out"
    :style="{ transform }"
    @pointermove="onMove"
    @pointerleave="onLeave"
  >
    <img v-if="src && !imgFailed" :key="src" :src="src" :alt="meta?.name" class="h-full w-full object-cover" loading="lazy" draggable="false" @error="imgFailed = true" />
    <div v-else-if="media.is3D" class="grid h-full w-full place-items-center bg-black text-sm text-white/75">封面暫無法顯示</div>
    <div v-else class="relative h-full w-full" :style="{ background: `linear-gradient(135deg, ${theme[0]}, ${theme[1]})` }">
      <!-- 地板格線：做出往遠方延伸的舞台 -->
      <div class="floor absolute inset-x-[-20%] bottom-[-35%] h-[75%]" />
      <!-- 光暈 -->
      <div class="absolute left-1/2 top-[38%] h-[70%] w-[55%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/25 blur-2xl" />
      <div class="absolute inset-0 grid place-items-center">
        <span class="emoji select-none" :class="animated ? 'emoji-float' : ''">{{ media.thumbnail }}</span>
      </div>
      <div class="absolute bottom-[8%] left-1/2 h-[7%] w-[28%] -translate-x-1/2 rounded-[50%] bg-black/35 blur-[3px]" />
      <div class="absolute left-[4%] top-[5%] rounded-lg bg-black/30 px-[3%] py-[1%] text-[clamp(9px,1.6cqw,14px)] font-black text-white/90">
        {{ String(meta?.number ?? '').padStart(3, '0') }}
      </div>
    </div>
    <!-- 光澤：跟著傾斜移動 -->
    <div
      v-if="tilt"
      class="pointer-events-none absolute inset-0 opacity-60"
      :style="{ background: `radial-gradient(circle at ${50 + ry * 3}% ${50 - rx * 4}%, rgba(255,255,255,0.28), transparent 55%)` }"
    />
    <div v-if="showName" class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-[5%] pb-[4%] pt-[12%]">
      <div class="truncate text-[clamp(11px,4.5cqw,22px)] font-black drop-shadow">{{ meta?.name }}</div>
    </div>
  </div>
</template>

<style scoped>
.cover {
  container-type: inline-size;
  transform-style: preserve-3d;
}
.floor {
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.22) 2px, transparent 2px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.22) 2px, transparent 2px);
  background-size: 12% 18%;
  transform: perspective(300px) rotateX(62deg);
  transform-origin: top center;
  mask-image: linear-gradient(to bottom, transparent, black 60%);
}
.emoji {
  font-size: 34cqw;
  line-height: 1;
  filter: drop-shadow(0 6px 0 rgba(0, 0, 0, 0.25)) drop-shadow(0 14px 18px rgba(0, 0, 0, 0.35));
  transform: perspective(400px) rotateX(10deg) rotateY(-12deg);
}
.emoji-float {
  animation: cover-float 3.2s ease-in-out infinite;
}
@keyframes cover-float {
  0%,
  100% {
    transform: perspective(400px) rotateX(10deg) rotateY(-14deg) translateY(0);
  }
  50% {
    transform: perspective(400px) rotateX(4deg) rotateY(14deg) translateY(-6%);
  }
}
</style>
