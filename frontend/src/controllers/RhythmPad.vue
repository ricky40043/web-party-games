<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { vibrate } from './motion'

interface RhythmFeedback {
  text: string
  color: string
  sub?: string
  kind?: 'perfect' | 'great' | 'good' | 'partial' | 'miss'
  lane?: number
  seq: number
}

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const lanes = computed(() => (props.state.lanes as number) ?? props.config.lanes ?? 2)
// 選填：每條軌道的文字與顏色（例如 🔪 / ↑），沒給就顯示 ♪ 與預設色
const labels = computed(() => props.state.buttons ?? props.config.buttons ?? [])
const COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f']
const flash = ref(-1)
const activeFeedback = ref<RhythmFeedback | null>(null)
const feedbackPop = ref(false)
let feedbackTimer: ReturnType<typeof setTimeout> | null = null
let lastFeedbackSeq = -1

const incomingFeedback = computed(() => {
  const fb = props.state.feedback as RhythmFeedback | undefined
  return fb && typeof fb.seq === 'number' ? fb : null
})

watch(incomingFeedback, (fb) => {
  if (!fb || fb.seq === lastFeedbackSeq) return
  lastFeedbackSeq = fb.seq
  activeFeedback.value = fb
  feedbackPop.value = false
  requestAnimationFrame(() => {
    feedbackPop.value = true
  })
  // 依判定給予不同體感震動：按對清脆、按錯雙震
  if (fb.kind === 'perfect') vibrate(24)
  else if (fb.kind === 'great' || fb.kind === 'good') vibrate(14)
  else if (fb.kind === 'miss') vibrate([28, 36, 28])

  if (feedbackTimer) clearTimeout(feedbackTimer)
  feedbackTimer = setTimeout(() => {
    activeFeedback.value = null
    feedbackPop.value = false
  }, 650)
})

function hit(e: PointerEvent, lane: number) {
  e.preventDefault()
  if (props.disabled || props.state.locked || !props.sender) return
  props.sender.discrete('beat', { lane })
  flash.value = lane
  vibrate(10)
  setTimeout(() => flash.value === lane && (flash.value = -1), 110)
}
</script>

<template>
  <div class="pad-surface flex h-full w-full flex-col items-center justify-center gap-2 px-3 py-1">
    <!-- 即時判定回饋條：按對／按錯立刻在手指上方跳出大字與色框 -->
    <div class="flex h-10 w-full max-w-[380px] items-center justify-center">
      <div
        v-if="activeFeedback"
        data-testid="rhythm-feedback"
        class="flex items-center gap-2 rounded-full border-2 px-4 py-1 text-base font-black tracking-wide shadow-lg transition-transform duration-100"
        :style="{
          color: activeFeedback.color,
          borderColor: activeFeedback.color,
          backgroundColor: 'rgba(15, 23, 42, 0.92)',
          boxShadow: `0 0 18px ${activeFeedback.color}66`,
          transform: feedbackPop ? 'scale(1.06)' : 'scale(0.88)',
        }"
      >
        <span>{{ activeFeedback.text }}</span>
        <span v-if="activeFeedback.sub" class="text-xs font-extrabold text-white/90">{{ activeFeedback.sub }}</span>
      </div>
      <div v-else class="text-xs font-bold tracking-wide text-white/45">
        箭頭落到黃線時按下對應按鍵
      </div>
    </div>

    <div
      class="grid w-full max-w-[380px] gap-3"
      :style="{ gridTemplateColumns: `repeat(${lanes}, minmax(0, 1fr))` }"
    >
      <button
        v-for="i in lanes"
        :key="i"
        :data-testid="`lane-${i - 1}`"
        class="pad-surface relative flex aspect-square max-h-[116px] w-full items-center justify-center overflow-hidden rounded-3xl border-[3px] border-white/85 text-3xl font-black text-white shadow-[0_7px_0_rgba(0,0,0,0.45),0_12px_24px_rgba(0,0,0,0.35)] transition-transform duration-75 active:translate-y-1"
        :style="{
          background: `linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 45%, rgba(0,0,0,0.22) 100%), ${labels[i - 1]?.color ?? COLORS[(i - 1) % COLORS.length]}`,
          transform: flash === i - 1 ? 'translateY(4px) scale(0.95)' : '',
          filter: flash === i - 1 ? 'brightness(1.4)' : '',
          boxShadow: activeFeedback && activeFeedback.lane === i - 1
            ? `0 0 24px ${activeFeedback.color}, 0 6px 0 rgba(0,0,0,0.45)`
            : undefined,
        }"
        @pointerdown="hit($event, i - 1)"
        @contextmenu.prevent
      >
        <span class="pointer-events-none absolute inset-x-3 top-1.5 h-2 rounded-full bg-white/35" />
        <span class="relative drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]">{{ labels[i - 1]?.label ?? '♪' }}</span>
      </button>
    </div>
  </div>
</template>
