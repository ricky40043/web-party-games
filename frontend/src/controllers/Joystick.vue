<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { capture, vibrate } from './motion'

const props = withDefaults(
  defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean; inputType?: string }>(),
  { inputType: 'axis' },
)
const emit = defineEmits<{ strike: [lane: number] }>()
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
  capture(e)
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
  if (props.disabled || props.state.locked || !props.sender) return
  // The direction held at the moment of pressing must precede the discrete action.
  if (props.state.rhythmClock || props.state.rhythmCalibrate) props.sender.flush(true)
  props.sender.discrete('press', { id: 'a' }, e.timeStamp)
  const { x, y } = knob.value
  const lane = props.config.rhythmTap ? 0 : Math.abs(x) > Math.abs(y) ? (x < 0 ? 2 : 3) : (y < 0 ? 0 : 1)
  emit('strike', lane)
  vibrate(10)
}
function secondaryAction(e: PointerEvent) {
  e.preventDefault()
  if (props.disabled || props.state.locked) return
  props.sender?.discrete('press', { id: 'b' })
  vibrate(10)
}
onBeforeUnmount(() => props.sender?.continuous(props.inputType, { x: 0, y: 0 }))
</script>

<template>
  <div class="pad-surface flex h-full w-full items-center justify-around gap-4" :class="[config.actionButton || config.secondaryActionButton ? 'flex-row' : 'flex-col', state.rhythmClock || state.rhythmCalibrate ? 'px-3 py-1' : 'p-4']">
    <div
      v-if="!config.rhythmTap"
      ref="base"
      data-testid="joystick"
      class="pad-surface relative aspect-square rounded-full border-4 border-white/40 bg-white/10"
      :class="state.rhythmClock || state.rhythmCalibrate ? 'w-[min(30vw,15dvh)]' : 'w-[min(56vw,44vh)]'"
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
    <div
      v-if="config.actionButton || config.secondaryActionButton"
      class="pad-surface flex flex-col items-center justify-center gap-4 sm:flex-row"
    >
      <button
        v-if="config.actionButton"
        data-testid="btn-action"
        class="pad-surface flex aspect-square w-28 flex-col items-center justify-center whitespace-pre-line rounded-full border-4 border-white/75 bg-gradient-to-b from-rose-400 to-rose-600 text-lg font-black leading-tight text-white shadow-lg active:scale-90"
        @pointerdown="action"
      >
        {{ config.actionButton }}
      </button>
      <button
        v-if="config.secondaryActionButton"
        data-testid="btn-secondary-action"
        class="pad-surface flex aspect-square w-28 flex-col items-center justify-center whitespace-pre-line rounded-full border-4 border-white/75 bg-gradient-to-b from-sky-400 to-blue-600 text-lg font-black leading-tight text-white shadow-lg active:scale-90"
        @pointerdown="secondaryAction"
      >
        {{ config.secondaryActionButton }}
      </button>
    </div>
  </div>
</template>
