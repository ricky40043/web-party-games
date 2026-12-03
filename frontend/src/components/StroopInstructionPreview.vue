<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { captureStroopInstructionImages, type StroopInstructionImage } from '@/games/047-stroop-color'
import type { RosterPlayer } from '@/sdk/types'
import { COLOR_NAME, instructionExamples } from '@/games/047-stroop-color/logic'

const props = defineProps<{ players: RosterPlayer[]; answerSeconds: number }>()
const images = ref<StroopInstructionImage[]>([])
const examples = instructionExamples()
let mounted = false
let generation = 0

async function capture() {
  const current = ++generation
  // 等待字型可用，避免截圖出現缺字；過期或已離開說明頁就不渲染。
  await document.fonts?.ready
  if (!mounted || current !== generation) return
  try {
    images.value = captureStroopInstructionImages(props.players, props.answerSeconds)
  } catch (err) {
    console.warn('顏色陷阱賽前截圖失敗', err)
    images.value = []
  }
}

onMounted(() => {
  mounted = true
  void capture()
})
watch(() => [props.answerSeconds, props.players.map(p => p.id + p.character + p.hex + p.name).join('|')], () => { if (mounted) void capture() })
onBeforeUnmount(() => { mounted = false; generation++ })
</script>

<template>
  <div class="grid w-[48vw] max-w-[48rem] grid-cols-2 gap-3" data-testid="stroop-instruction-preview">
    <figure v-for="(q, i) in examples" :key="i" class="min-w-0 overflow-hidden rounded-xl border-2 bg-black/40" :class="i === 0 ? 'border-sky-400' : 'border-orange-400'">
      <figcaption class="bg-black/45 px-2 py-2 text-center text-lg font-black">
        {{ i === 0 ? '第一階段・看字體顏色' : '第二階段・看文字意思' }}
      </figcaption>
      <img
        v-if="images[i]"
        :src="images[i].src"
        :alt="i === 0 ? '遊戲第一階段：藍色的紅字' : '遊戲第二階段：藍色的紅字'"
        :data-testid="'stroop-example-image-' + (i + 1)"
        class="block aspect-video w-full object-contain"
      />
      <div v-else class="grid aspect-video w-full place-items-center bg-[#130d38] text-7xl font-black text-[#1e6bff]">紅</div>
      <div class="bg-black/50 px-2 py-2 text-center text-lg font-black">
        正確答案：<span :class="i === 0 ? 'text-sky-300' : 'text-red-400'">{{ COLOR_NAME[q.answer] }}色</span>
      </div>
    </figure>
  </div>
</template>
