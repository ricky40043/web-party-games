<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { vibrate } from './motion'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const lanes = computed(() => (props.state.lanes as number) ?? props.config.lanes ?? 2)
// 選填：每條軌道的文字與顏色（例如 🔪 / ↑），沒給就顯示 ♪ 與預設色
const labels = computed(() => props.state.buttons ?? props.config.buttons ?? [])
const COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f']
const flash = ref(-1)
const emit = defineEmits<{ strike: [lane: number] }>()
let flashTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(flashTimer))

function hit(e: PointerEvent, lane: number) {
  e.preventDefault()
  if (props.disabled || props.state.locked || !props.sender) return
  props.sender.discrete('beat', { lane }, e.timeStamp)
  emit('strike', lane)
  flash.value = lane
  vibrate(10)
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => { flash.value = -1 }, 165)
}
</script>

<template>
  <div class="pad-surface flex h-full w-full flex-col items-center justify-center gap-2 overflow-hidden px-3 py-1">
    <div
      class="grid h-full max-h-[112px] w-full max-w-[380px] items-center gap-3"
      :style="{
        gridTemplateColumns: `repeat(${lanes}, minmax(0, 1fr))`,
        maxWidth: lanes === 1 ? '220px' : undefined,
      }"
    >
      <button
        v-for="i in lanes"
        :key="i"
        :data-testid="`lane-${i - 1}`"
        :disabled="disabled || state.locked || !sender"
        :aria-label="labels[i - 1]?.label ?? `拍點 ${i}`"
        class="pad-surface relative flex h-full min-h-[58px] max-h-[104px] w-full items-center justify-center overflow-hidden touch-manipulation rounded-3xl border-[3px] border-white/85 text-2xl sm:text-3xl font-black text-white shadow-[0_7px_0_rgba(0,0,0,0.45),0_12px_24px_rgba(0,0,0,0.35)] transition-transform duration-75 active:translate-y-1"
        :style="{
          maxHeight: '104px',
          background: `linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 45%, rgba(0,0,0,0.22) 100%), ${labels[i - 1]?.color ?? COLORS[(i - 1) % COLORS.length]}`,
          transform: flash === i - 1 ? 'translateY(4px) scale(0.95)' : '',
          filter: flash === i - 1 ? 'brightness(1.4)' : '',
          boxShadow: flash === i - 1 ? '0 0 28px #d5fbff, inset 0 0 24px #fff' : undefined,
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
