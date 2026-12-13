<script setup lang="ts">
import { ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { vibrate } from './motion'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const pressed = ref(false)
const count = ref(0)

function down(e: PointerEvent) {
  e.preventDefault()
  if (props.disabled || props.state.locked || !props.sender) return
  pressed.value = true
  count.value++
  props.sender.discrete('press', {}, e.timeStamp)
  vibrate(8)
}
</script>

<template>
  <div class="pad-surface flex h-full w-full items-center justify-center p-6">
    <button
      data-testid="btn-main"
      class="pad-surface aspect-square w-[min(78vw,58vh)] rounded-full border-[10px] border-white/80 text-4xl font-black shadow-2xl transition-transform"
      :class="[pressed ? 'scale-95 brightness-110' : '', disabled || state.locked ? 'bg-slate-500' : 'bg-party-400 text-[#2a1a00]']"
      @pointerdown="down"
      @pointerup="pressed = false"
      @pointercancel="pressed = false"
      @pointerleave="pressed = false"
      @contextmenu.prevent
    >
      {{ state.locked ? '等一下…' : config.label || '按！' }}
    </button>
  </div>
</template>
