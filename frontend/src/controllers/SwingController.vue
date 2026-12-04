<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import MotionGate from './MotionGate.vue'
import { SwingDetector, resolveSwingDirection, capture, vibrate, type MotionSample } from './motion'
import { useMotionGate } from './useMotionGate'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const detector = new SwingDetector()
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
    detector.reset()
    return
  }
  const ev = detector.push(s)
  if (!ev) return
  const dir = resolveSwingDirection(props.config.swingDirection, ev.dir)
  props.sender.discrete('swing', { dir, measuredDir: ev.dir, power: Math.round(ev.power * 100) / 100 })
  lastPower.value = ev.power
  swings.value++
  vibrate(20)
}
const gate = useMotionGate(onSample)

// 觸控替代：按住蓄力、放開出手，0.9 秒充滿
const charging = ref(false)
const charge = ref(0)
let startAt = 0
let raf = 0
function tick() {
  charge.value = Math.min(1, (performance.now() - startAt) / 900)
  if (charging.value) raf = requestAnimationFrame(tick)
}
function holdDown(e: PointerEvent) {
  e.preventDefault()
  if (blocked.value || !props.sender || charging.value) return
  capture(e)
  charging.value = true
  startAt = performance.now()
  tick()
}
function holdUp() {
  if (!charging.value) return
  charging.value = false
  cancelAnimationFrame(raf)
  if (blocked.value || !props.sender) { charge.value = 0; return }
  const power = Math.max(0.05, Math.min(1, (performance.now() - startAt) / 900))
  const dir = resolveSwingDirection(props.config.swingDirection, 'down')
  props.sender.discrete('swing', { dir, power: Math.round(power * 100) / 100, fallback: true })
  lastPower.value = power
  swings.value++
  charge.value = 0
  vibrate(20)
}
function cancelCharge() {
  charging.value = false
  cancelAnimationFrame(raf)
  charge.value = 0
}
watch(blocked, () => { detector.reset(); cancelCharge() })
watch(() => gate.active.value, () => { detector.reset(); lastSampleAt = -Infinity; liveMagnitude.value = 0; cancelCharge() })
watch(() => props.sender, () => { detector.reset(); swings.value = 0; lastPower.value = 0; cancelCharge() })
onBeforeUnmount(cancelCharge)
</script>

<template>
  <MotionGate
    :active="gate.active.value"
    :fallback="gate.fallback.value"
    :message="gate.message.value"
    :can-use-motion="gate.support === 'ok' || gate.support === 'needs-permission'"
    :safety-notice="config.safetyNotice !== false"
    verb="揮動"
    @enable="gate.enable()"
    @fallback="gate.useFallback($event)"
  >
    <div class="flex h-full flex-col items-center justify-center gap-6 text-center">
      <div class="text-8xl" :class="blocked ? 'opacity-40' : 'animate-swing'">🔨</div>
      <p class="text-2xl font-black">{{ blocked ? '等一下…' : config.swingDirection === 'up' ? '往上揮一下！' : config.swingDirection === 'down' ? '往下揮一下！' : '揮動一下！' }}</p>
      <p data-testid="swing-feedback" class="text-lg font-bold text-party-300" aria-live="polite">已偵測 {{ swings }} 次揮動</p>
      <p class="text-sm text-white/70">感測加速度 {{ liveMagnitude }} m/s² · 輕鬆揮動手腕即可</p>
      <div class="h-4 w-64 overflow-hidden rounded-full bg-white/15">
        <div class="h-full bg-party-400 transition-all" :style="{ width: `${lastPower * 100}%` }" />
      </div>
    </div>
    <template #fallback>
      <div class="flex h-full flex-col items-center justify-center gap-4 p-6">
        <button
          data-testid="btn-swing"
          class="pad-surface relative aspect-square w-[min(74vw,50vh)] overflow-hidden rounded-full border-[8px] border-white/80 bg-sky2-400 text-3xl font-black text-[#00263a]"
          :class="blocked ? 'opacity-40' : ''"
          @pointerdown="holdDown"
          @pointerup="holdUp"
          @pointercancel="cancelCharge"
          @lostpointercapture="cancelCharge"
        >
          <span class="absolute inset-x-0 bottom-0 bg-rose-500/70" :style="{ height: `${charge * 100}%` }" />
          <span class="relative">{{ charging ? '放開出手' : '按住蓄力' }}</span>
        </button>
        <p class="text-white/70">按越久力道越大，放開就揮</p>
      </div>
    </template>
  </MotionGate>
</template>
