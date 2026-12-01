<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { vibrate } from './motion'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const lanes = computed(() => (props.state.lanes as number) ?? props.config.lanes ?? 2)
// 選填：每條軌道的文字與顏色（例如 🔪 / ↑），沒給就顯示 ♪ 與預設色
const labels = computed(() => props.state.buttons ?? props.config.buttons ?? [])
const COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f']
const flash = ref(-1)

function hit(e: PointerEvent, lane: number) {
  e.preventDefault()
  if (props.disabled || props.state.locked || !props.sender) return
  props.sender.discrete('beat', { lane })
  flash.value = lane
  vibrate(8)
  setTimeout(() => flash.value === lane && (flash.value = -1), 90)
}
</script>

<template>
  <div class="pad-surface grid h-full w-full gap-3 p-4" :style="{ gridTemplateColumns: `repeat(${lanes}, minmax(0, 1fr))` }">
    <button
      v-for="i in lanes"
      :key="i"
      :data-testid="`lane-${i - 1}`"
      class="pad-surface rounded-3xl border-4 border-white/70 text-3xl font-black shadow-xl"
      :style="{ background: labels[i - 1]?.color ?? COLORS[(i - 1) % COLORS.length], filter: flash === i - 1 ? 'brightness(1.5)' : '' }"
      @pointerdown="hit($event, i - 1)"
      @contextmenu.prevent
    >
      {{ labels[i - 1]?.label ?? '♪' }}
    </button>
  </div>
</template>
