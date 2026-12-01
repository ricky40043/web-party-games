<script setup lang="ts">
import { ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { vibrate } from './motion'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const holding = ref(false)

function down(e: PointerEvent) {
  e.preventDefault()
  if (holding.value || props.disabled || props.state.locked || !props.sender) return
  ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
  holding.value = true
  props.sender.discrete('press')
  vibrate(15)
}

function up(e: PointerEvent) {
  e.preventDefault()
  if (!holding.value) return
  holding.value = false
  props.sender?.discrete('release')
  vibrate(8)
}
</script>

<template>
  <div class="pad-surface flex h-full w-full flex-col items-center justify-center gap-4 p-6">
    <button
      data-testid="btn-hold"
      class="pad-surface aspect-square w-[min(78vw,56vh)] rounded-full border-[10px] text-3xl font-black shadow-2xl transition"
      :class="holding ? 'scale-95 border-party-300 bg-rose-500 text-white' : disabled || state.locked ? 'border-white/40 bg-slate-500' : 'border-white/80 bg-sky2-400 text-[#00263a]'"
      @pointerdown="down"
      @pointerup="up"
      @pointercancel="up"
      @lostpointercapture="up"
      @contextmenu.prevent
    >
      {{ holding ? '放開！' : config.label || '按住' }}
    </button>
    <p class="text-white/70">按住不放，時機到了再放開</p>
  </div>
</template>
