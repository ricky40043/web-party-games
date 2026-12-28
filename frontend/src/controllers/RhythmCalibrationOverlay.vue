<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { serverClock } from '@/sdk/clock'
import { InputSender } from '@/sdk/input'
import type { ControllerConfig } from '@/sdk/types'
import {
  RHYTHM_CALIBRATION_TAPS,
  computeCalibrationOffset,
  loadSavedRhythmOffset,
  nearestBeatDeltaMs,
  resolveCalibrationMode,
  saveRhythmOffset,
  type RhythmCalibrationState,
} from '@/sdk/rhythm-calibration'
import Joystick from './Joystick.vue'
import RhythmPad from './RhythmPad.vue'
import SwingController from './SwingController.vue'
import SwipeDirection from './SwipeDirection.vue'

const props = defineProps<{
  config: ControllerConfig
  calibration: RhythmCalibrationState
  sender: InputSender | null
  disabled?: boolean
}>()

// ControllerPanel keys this component by round. Use the real controls, including
// motion permission/fallback and original event timestamps, without sending
// gameplay inputs to the host before the song starts.
const cal = props.calibration
const mode = cal.mode ?? resolveCalibrationMode(props.config).mode
const pulling = cal.gameId?.startsWith('250-')
const directions = pulling ? ['←', '↓', '→'] : ['↑', '↓', '←', '→']
const config = mode === 'action' ? { ...props.config, rhythmTap: false } : props.config
const controls = { tap: RhythmPad, action: Joystick, swing: SwingController, thrust: SwingController, swipe: SwipeDirection }
const controlState = {
  rhythmCalibrate: cal,
  buttons: cal.gameId?.startsWith('020-') ? [{ id: '0', label: '高音' }, { id: '1', label: '低音' }] : config.buttons,
}
const deltas = ref<number[]>([])
const offset = ref(loadSavedRhythmOffset(mode))
const done = computed(() => deltas.value.length >= RHYTHM_CALIBRATION_TAPS)
const lane = computed(() => deltas.value.length % (config.lanes ?? 2))
const direction = computed(() => directions[deltas.value.length % directions.length])
const prompt = computed(() => {
  if (done.value) return '校正完成'
  if (mode === 'action') return `推住 ${direction.value} ＋ 按${config.actionButton}`
  if (mode === 'tap') return `按「${controlState.buttons?.[lane.value]?.label ?? lane.value + 1}」`
  return cal.actionLabel
})
const hint = ref('兩側光點會合時跟拍')
const seconds = ref(10)
const meter = ref<HTMLElement>()
let raf = 0
let lastBeat = 0
let axis = ''
const local = new InputSender(cal.gameId ?? '', cal.round, (_, event) => {
  if (props.disabled || done.value || !props.sender) return
  const data = event.inputData as Record<string, unknown>
  if (event.inputType === 'axis') {
    const x = Number(data.x), y = Number(data.y)
    axis = Math.hypot(x, y) < (pulling ? 0.3 : 0.35) ? ''
      : Math.abs(x) > Math.abs(y) ? (x < 0 ? '←' : '→') : (y > 0 ? '↑' : '↓')
    return
  }
  if (mode === 'action' && (data.id !== 'a' || axis !== direction.value)) {
    hint.value = `先推住 ${direction.value} 再按${config.actionButton}`
    return
  }
  if (mode === 'tap' && data.lane !== lane.value) {
    hint.value = `請${prompt.value}`
    return
  }
  if (mode === 'swipe' && data.id !== 'down') return
  const time = Number(event.timestamp)
  const beat = Math.round((time - cal.originServerMs) / cal.beatMs)
  if (time >= cal.endsServerMs || beat <= lastBeat) {
    hint.value = '等下一拍'
    return
  }
  lastBeat = beat
  const delta = nearestBeatDeltaMs(time, cal.originServerMs, cal.beatMs)
  deltas.value.push(delta)
  hint.value = Math.abs(delta) <= 35 ? '準！' : `${delta > 0 ? '晚' : '早'} ${Math.round(Math.abs(delta))} ms`
  // Give the host a robust provisional estimate if the deadline cuts us short.
  if (deltas.value.length >= 3) offset.value = computeCalibrationOffset(deltas.value)
  props.sender.discrete('rhythm-cal-progress', { taps: deltas.value.length, offsetMs: offset.value })
  if (done.value) {
    offset.value = saveRhythmOffset(offset.value ?? 0, mode)
    props.sender.discrete('rhythm-cal-done', { offsetMs: offset.value })
  }
})

const keys: Record<string, [number, number]> = {
  arrowleft: [-1, 0], arrowright: [1, 0], arrowdown: [0, -1], arrowup: [0, 1],
  a: [-1, 0], d: [1, 0], s: [0, -1], w: [0, 1],
}
function keyboard(e: KeyboardEvent) {
  if (props.disabled || done.value || e.repeat || e.ctrlKey || e.metaKey || e.altKey ||
    (e.target as HTMLElement)?.closest?.('input,select,textarea,[contenteditable]')) return
  const key = e.key.toLowerCase()
  if (mode === 'action' && keys[key]) {
    const [x, y] = e.type === 'keydown' ? keys[key] : [0, 0]
    local.continuous('axis', { x, y })
    local.flush(true)
  } else if (e.type === 'keyup') return
  else if (mode === 'tap' && /^[1-9]$/.test(key)) local.discrete('beat', { lane: Number(key) - 1 }, e.timeStamp)
  else if (key === ' ' && mode === 'action') local.discrete('press', { id: 'a' }, e.timeStamp)
  else if (key === ' ' && (mode === 'swing' || mode === 'thrust')) local.discrete('swing', {}, e.timeStamp)
  else return
  e.preventDefault()
}

function tick() {
  const now = serverClock.now()
  seconds.value = Math.max(0, Math.ceil((cal.endsServerMs - now) / 1000))
  const beats = Math.max(0, now - cal.originServerMs) / cal.beatMs
  const progress = beats % 1
  meter.value?.style.setProperty('--travel', `${progress * 50}%`)
  meter.value?.classList.toggle('pulse', beats >= 1 && progress < 0.2)
  if (seconds.value && !done.value) raf = requestAnimationFrame(tick)
}

onMounted(() => {
  if (offset.value !== null) props.sender?.discrete('rhythm-cal-progress', { taps: 0, offsetMs: offset.value })
  window.addEventListener('keydown', keyboard)
  window.addEventListener('keyup', keyboard)
  tick()
})
onUnmounted(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('keydown', keyboard)
  window.removeEventListener('keyup', keyboard)
  local.stop()
})
</script>

<template>
  <div data-testid="rhythm-calibration-overlay" class="flex h-full w-full flex-col items-center gap-1 overflow-y-auto [justify-content:safe_center] bg-slate-950 px-3 py-1 text-center font-bold text-white">
    <template v-if="done">
      <p class="text-2xl text-emerald-300">✓ 校正完成</p>
      <p>已補償 {{ offset }} ms，等待開局</p>
    </template>
    <template v-else>
      <div class="flex w-full max-w-sm shrink-0 justify-between pt-1 text-sm text-cyan-200">
        <span>開局對拍 · {{ seconds }} 秒</span>
        <span>{{ deltas.length }} / {{ RHYTHM_CALIBRATION_TAPS }}</span>
      </div>
      <p class="shrink-0 text-xl font-black text-yellow-200">{{ prompt }}</p>
      <div ref="meter" class="meter relative my-2 h-1 w-4/5 max-w-xs shrink-0 rounded bg-cyan-300/30" aria-hidden="true"><i /></div>
      <p data-testid="rhythm-calibration-hint" class="shrink-0 text-sm text-cyan-100" aria-live="polite">{{ hint }}</p>
      <div class="mt-2 min-h-0 w-full max-w-lg shrink-0 overflow-hidden" :class="mode === 'swing' || mode === 'thrust' ? 'h-48 sm:h-64' : mode === 'action' ? 'h-44 sm:h-52' : 'h-28'">
        <component :is="controls[mode]" :config="config" :state="controlState" :sender="local" :disabled="disabled || !sender" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.meter::before, .meter::after, .meter i {
  content: ''; position: absolute; top: 50%; width: 13px; height: 13px;
  border-radius: 50%; background: #a5f3fc; transform: translate(-50%, -50%);
}
.meter::before { left: var(--travel) }
.meter::after { left: calc(100% - var(--travel)) }
.meter i { left: 50%; background: #15284b; box-shadow: 0 0 0 3px white }
.meter.pulse i { background: #fde047; box-shadow: 0 0 16px 7px #fde047 }
</style>
