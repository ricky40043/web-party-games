<script setup lang="ts">
import { computed } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { vibrate } from './motion'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const DEFAULT_COLORS = ['#ff4d6d', '#3a86ff', '#2ec27e', '#ffd23f', '#9b5de5', '#ff8c1a']

const buttons = computed(() => props.state.buttons ?? props.config.buttons ?? [])
const columns = computed(() => (props.state.columns as number) ?? props.config.columns ?? (buttons.value.length <= 2 ? 2 : 2))
const isEnabled = (id: string) => !props.state.enabled || props.state.enabled.includes(id)

function press(e: PointerEvent, id: string) {
  e.preventDefault()
  if (props.disabled || props.state.locked || !props.sender || !isEnabled(id)) return
  props.sender.discrete('press', { id }, e.timeStamp)
  vibrate(10)
}
</script>

<template>
  <div class="pad-surface grid h-full w-full gap-3 p-4" :style="{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }">
    <button
      v-for="(b, i) in buttons"
      :key="b.id"
      :data-testid="`btn-${b.id}`"
      class="pad-surface flex flex-col items-center justify-center rounded-3xl border-4 border-white/70 px-2 text-center text-2xl font-black text-white shadow-xl active:scale-95 active:brightness-125"
      :class="disabled || state.locked || !isEnabled(b.id) ? 'opacity-35' : ''"
      :style="{ background: b.color || DEFAULT_COLORS[i % DEFAULT_COLORS.length] }"
      @pointerdown="press($event, b.id)"
      @contextmenu.prevent
    >
      <span class="leading-tight">{{ b.label }}</span>
      <span v-if="b.hint" class="mt-1 text-sm font-semibold opacity-80">{{ b.hint }}</span>
    </button>
  </div>
</template>
