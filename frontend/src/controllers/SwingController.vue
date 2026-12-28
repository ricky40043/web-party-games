<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import MotionGate from './MotionGate.vue'
import { ForwardThrustDetector, SwingDetector, resolveSwingDirection, capture, vibrate, type MotionSample } from './motion'
import { useMotionGate } from './useMotionGate'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const emit = defineEmits<{ strike: [lane: number] }>()
const thrust = computed(() => props.config.swingDirection === 'forward')
const detector = computed(() => thrust.value ? new ForwardThrustDetector() : props.config.rhythmTap ? SwingDetector.forRhythm() : new SwingDetector())
const lastPower = ref(0)
const swings = ref(0)
const liveMagnitude = ref(0)
let lastSampleAt = -Infinity
const blocked = computed(() => props.disabled || Boolean(props.state.locked))

function onSample(s: MotionSample) {
  if (s.t - lastSampleAt >= 100) {
    lastSampleAt = s.t
    liveMagnitude.value = Math.round(Math.hypot(s.x, s.y, s.z) * 10) / 10
  }
  // 倒數、暫停、答題鎖定、斷線等期間不累積揮動，也不在解鎖後補送。
  if (blocked.value || !props.sender) {
    detector.value.reset()
    return
  }
  const ev = detector.value.push(s)
  if (!ev) return
  const dir = resolveSwingDirection(props.config.swingDirection, ev.dir)
  props.sender.discrete('swing', { dir, measuredDir: ev.dir, power: Math.round(ev.power * 100) / 100 }, props.config.rhythmTap ? ev.at : undefined)
  lastPower.value = ev.power
  swings.value++
  emit('strike', 0)
  vibrate(20)
}
const gate = useMotionGate(onSample)

// 觸控替代：按住蓄力、放開出手，0.9 秒充滿
const charging = ref(false)
const charge = ref(0)
let startAt = 0
let pressedAt = 0
let owner: number | null = null
let raf = 0
function tick() {
  charge.value = Math.min(1, (performance.now() - startAt) / 900)
  if (charging.value) raf = requestAnimationFrame(tick)
}
function holdDown(e: PointerEvent) {
  e.preventDefault()
  if (blocked.value || !props.sender || charging.value) return
  if (props.config.rhythmTap) {
    props.sender.discrete('swing', { dir: thrust.value ? 'forward' : 'down', power: 0.65, fallback: true }, e.timeStamp)
    emit('strike', 0)
    vibrate(20)
    return
  }
  capture(e)
  owner = e.pointerId
  pressedAt = e.timeStamp
  charging.value = true
  startAt = performance.now()
  tick()
}
function holdUp(e: PointerEvent) {
  if (!charging.value || owner !== e.pointerId) return
  owner = null
  charging.value = false
  cancelAnimationFrame(raf)
  if (blocked.value || !props.sender) { charge.value = 0; return }
  // Both timestamps originate from the same pointer, even when rendering delays dispatch.
  const duration = e.timeStamp - pressedAt
  const power = Math.max(0.05, Math.min(1, duration / 900))
  const dir = resolveSwingDirection(props.config.swingDirection, 'down')
  props.sender.discrete('swing', { dir, power: Math.round(power * 100) / 100, fallback: true }, e.timeStamp)
  lastPower.value = power
  swings.value++
  charge.value = 0
  vibrate(20)
}
function cancelPointer(e: PointerEvent) {
  if (owner === e.pointerId) cancelCharge()
}
function cancelCharge() {
  owner = null
  charging.value = false
  cancelAnimationFrame(raf)
  charge.value = 0
}
watch(blocked, () => { detector.value.reset(); cancelCharge() })
watch(() => gate.active.value, () => { detector.value.reset(); lastSampleAt = -Infinity; liveMagnitude.value = 0; cancelCharge() })
watch(() => props.sender, () => { detector.value.reset(); swings.value = 0; lastPower.value = 0; cancelCharge() })
onBeforeUnmount(cancelCharge)
</script>

<template>
  <MotionGate
    :active="gate.active.value"
    :checking="gate.checking.value"
    :fallback="gate.fallback.value"
    :message="gate.message.value"
    :can-use-motion="gate.canUseMotion.value"
    :safety-notice="config.safetyNotice !== false"
    :compact="Boolean(config.rhythmTap)"
    :verb="thrust ? '往前穿刺' : '揮動'"
    @enable="gate.enable()"
    @fallback="gate.useFallback($event)"
  >
    <div class="flex h-full flex-col items-center justify-center text-center" :class="config.rhythmTap ? 'gap-0.5 py-0.5' : 'gap-6'">
      <div :class="[config.rhythmTap ? 'text-2xl leading-none' : 'text-8xl', blocked ? 'opacity-40' : 'animate-swing']">{{ thrust ? '🍓' : config.rhythmTap ? '🎼' : '🔨' }}</div>
      <p class="font-black" :class="config.rhythmTap ? 'text-sm leading-tight' : 'text-2xl'">{{ blocked ? '等一下…' : state.rhythmCalibrate ? (thrust ? '螢幕朝自己，跟著節拍向前短推' : '跟著節拍輕揮手腕') : thrust ? '螢幕朝自己，水果到線時把手機向前短推' : config.rhythmTap ? '音符到線時揮動' : config.swingDirection === 'up' ? '往上揮一下！' : config.swingDirection === 'down' ? '往下揮一下！' : '揮動一下！' }}</p>
      <p data-testid="swing-feedback" class="font-bold text-party-300" :class="config.rhythmTap ? 'text-sm leading-tight' : 'text-lg'" aria-live="polite">已偵測 {{ swings }} 次{{ thrust ? '穿刺' : '揮動' }}</p>
      <p v-if="!config.rhythmTap" class="text-sm text-white/70">感測加速度 {{ liveMagnitude }} m/s² · 輕鬆揮動手腕即可</p>
      <div v-if="!config.rhythmTap" class="h-4 w-64 overflow-hidden rounded-full bg-white/15">
        <div class="h-full bg-party-400 transition-all" :style="{ width: `${lastPower * 100}%` }" />
      </div>
    </div>
    <template #fallback>
      <div class="flex h-full flex-col items-center justify-center" :class="config.rhythmTap ? 'gap-1 px-3 py-1' : 'gap-4 p-6'">
        <button
          data-testid="btn-swing"
          class="pad-surface relative overflow-hidden border-white/80 bg-sky2-400 text-3xl font-black text-[#00263a]"
          :class="blocked ? 'opacity-40' : ''"
          :style="config.rhythmTap ? 'height: min(68px, 12dvh); width: min(84vw, 340px); border-width: 3px; border-radius: 1.25rem; font-size: 1.25rem' : 'aspect-ratio: 1; width: min(74vw, 50vh); border-width: 8px; border-radius: 9999px'"
          @pointerdown="holdDown"
          @pointerup="holdUp"
          @pointercancel="cancelPointer"
          @lostpointercapture="cancelPointer"
        >
          <span class="absolute inset-x-0 bottom-0 bg-rose-500/70" :style="{ height: `${charge * 100}%` }" />
          <span class="relative">{{ thrust ? '模擬穿刺' : config.rhythmTap ? '♪ 指揮' : charging ? '放開出手' : '按住蓄力' }}</span>
        </button>
        <p class="text-xs text-white/75">{{ state.rhythmCalibrate ? '跟著節拍點一下' : config.rhythmTap ? '音符到線時點一下' : '按越久力道越大，放開就揮' }}</p>
      </div>
    </template>
  </MotionGate>
</template>
