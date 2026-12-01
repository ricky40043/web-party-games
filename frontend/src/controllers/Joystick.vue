<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { vibrate } from './motion'

const props = withDefaults(
  defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean; inputType?: string }>(),
  { inputType: 'axis' },
)
const base = ref<HTMLElement | null>(null)
const knob = ref({ x: 0, y: 0 })
let pointer = -1

function update(e: PointerEvent) {
  const el = base.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const radius = r.width / 2
  let x = (e.clientX - (r.left + radius)) / radius
  let y = (e.clientY - (r.top + radius)) / radius
  const len = Math.hypot(x, y)
  if (len > 1) {
    x /= len
    y /= len
  }
  knob.value = { x, y }
  // y 往上為正，比較符合遊戲直覺
  props.sender?.continuous(props.inputType, { x: Math.round(x * 100) / 100, y: Math.round(-y * 100) / 100 })
}

function down(e: PointerEvent) {
  e.preventDefault()
  if (props.disabled || props.state.locked) return
  pointer = e.pointerId
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  update(e)
}
function move(e: PointerEvent) {
  if (e.pointerId === pointer) update(e)
}
function up(e: PointerEvent) {
  if (e.pointerId !== pointer) return
  pointer = -1
  knob.value = { x: 0, y: 0 }
  props.sender?.continuous(props.inputType, { x: 0, y: 0 })
  props.sender?.flush(true) // 放開要立刻到，不等下一個 tick
}
function action(e: PointerEvent) {
  e.preventDefault()
  if (props.disabled || props.state.locked) return
  props.sender?.discrete('press', { id: 'a' })
  vibrate(10)
}
onBeforeUnmount(() => props.sender?.continuous(props.inputType, { x: 0, y: 0 }))
</script>

<template>
  <div class="pad-surface flex h-full w-full items-center justify-around gap-4 p-4" :class="config.actionButton ? 'flex-row' : 'flex-col'">
    <div
      ref="base"
      data-testid="joystick"
      class="pad-surface relative aspect-square w-[min(70vw,48vh)] rounded-full border-4 border-white/40 bg-white/10"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
    >
      <div
        class="pointer-events-none absolute left-1/2 top-1/2 h-1/3 w-1/3 rounded-full bg-party-400 shadow-xl"
        :style="{ transform: `translate(calc(-50% + ${knob.x * 100}%), calc(-50% + ${knob.y * 100}%))` }"
      />
    </div>
    <button
      v-if="config.actionButton"
      data-testid="btn-action"
      class="pad-surface aspect-square w-28 rounded-full border-4 border-white/70 bg-rose-500 text-xl font-black active:scale-90"
      @pointerdown="action"
    >
      {{ config.actionButton }}
    </button>
  </div>
</template>
