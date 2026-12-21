<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
  if (radius <= 0) return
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
  if (props.disabled || props.state.locked || !props.sender || (pointer !== -1 && pointer !== e.pointerId)) return
  pointer = e.pointerId
  capture(e)
  update(e)
  props.sender.flush() // 即使短推不足一個 40ms 傳輸週期也要先送出方向
}
function move(e: PointerEvent) {
  if (e.pointerId === pointer && !props.disabled && !props.state.locked) update(e)
}
function up(e: PointerEvent) {
  if (e.pointerId === pointer) release()
}
function resetKnob() {
  pointer = -1
  knob.value = { x: 0, y: 0 }
}
function release() {
  if (pointer === -1) return
  resetKnob()
  props.sender?.continuous(props.inputType, { x: 0, y: 0 })
  props.sender?.flush(true) // 放開要立刻到，不等下一個 tick
}
function action(e: PointerEvent) {
  e.preventDefault()
  if (props.disabled || props.state.locked || !props.sender) return
  // The direction held at the moment of pressing must precede the discrete action.
  props.sender.flush(Boolean(props.state.rhythmClock || props.state.rhythmCalibrate))
  props.sender.discrete('press', { id: 'a' }, e.timeStamp)
  const { x, y } = knob.value
  const lane = props.config.rhythmTap ? 0 : Math.abs(x) > Math.abs(y) ? (x < 0 ? 2 : 3) : (y < 0 ? 0 : 1)
  emit('strike', lane)
  vibrate(10)
}
function secondaryAction(e: PointerEvent) {
  e.preventDefault()
  if (props.disabled || props.state.locked) return
  props.sender?.flush()
  props.sender?.discrete('press', { id: 'b' }, e.timeStamp)
  vibrate(10)
}
// 背景切換、指標被瀏覽器收走時，及時結束方向心跳，避免回到遊戲仍往前跑。
function visibility() { if (document.hidden) release() }
watch(() => props.sender, resetKnob)
watch(() => props.disabled || props.state.locked, blocked => { if (blocked) release() })
onMounted(() => {
  window.addEventListener('blur', release)
  document.addEventListener('visibilitychange', visibility)
})
onBeforeUnmount(() => {
  window.removeEventListener('blur', release)
  document.removeEventListener('visibilitychange', visibility)
  release()
})
</script>

<template>
  <div class="pad-surface flex h-full w-full items-center justify-around gap-4" :class="[config.actionButton || config.secondaryActionButton ? 'flex-row' : 'flex-col', state.rhythmClock || state.rhythmCalibrate ? 'px-3 py-1' : 'p-4']">
    <div
      v-if="!config.rhythmTap"
      ref="base"
      data-testid="joystick"
      class="pad-surface stick relative aspect-square rounded-full"
      :data-moving="Math.hypot(knob.x, knob.y) > .15"
      :class="state.rhythmClock || state.rhythmCalibrate ? 'w-[min(30vw,15dvh)]' : 'w-[min(56vw,44vh)]'"
      @pointerdown="down"
      @pointermove="move"
      @pointerup="up"
      @pointercancel="up"
      @lostpointercapture="up"
    >
      <svg aria-hidden="true" viewBox="0 0 100 100" class="pointer-events-none absolute inset-0 h-full w-full">
        <circle cx="50" cy="50" r="33" fill="none" stroke="#b8c7ff" opacity=".22" stroke-dasharray="1 3.15" />
        <path v-for="(dot, i) in [-knob.y, knob.x, knob.y, -knob.x]" :key="i"
          d="M44 12 L50 7 L56 12" fill="none" stroke-linecap="round" stroke-linejoin="round"
          :stroke="dot > .3 ? '#ffe586' : '#b8c7ff'" :stroke-width="dot > .3 ? 3.5 : 2"
          :transform="`rotate(${90*i} 50 50)`" />
      </svg>
      <div
        class="thumb pointer-events-none absolute left-1/2 top-1/2 h-1/3 w-1/3 rounded-full"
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

<style scoped>
.stick {
  background: radial-gradient(circle, #171733 16%, #272450 60%, #3c3c68 74%);
  border: 2px solid #777da8;
  box-shadow: inset 0 3px 12px #101126b3, 0 0 0 5px #12102e, 0 8px 18px #0c0b21aa;
}
.stick[data-moving="true"] {
  border-color: #99e7ff;
  box-shadow: inset 0 0 18px #48cbff42, 0 0 0 5px #12102e, 0 0 18px #48cbff66;
}
.thumb {
  background: radial-gradient(circle at 42% 31%, #fff3b5, #ffc33d 58%, #ed951b);
  box-shadow: inset 0 2px 2px #fff9, 0 4px #ac5b17, 0 7px 10px #0008;
}
.stick[data-moving="true"] .thumb { box-shadow: 0 0 0 3px #fff5bf, 0 3px 14px #ffbd3999; }
button:active { box-shadow: 0 0 0 5px #fffa, 0 0 24px #ffffff80; }
</style>
