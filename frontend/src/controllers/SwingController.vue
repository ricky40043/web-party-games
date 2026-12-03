<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import MotionGate from './MotionGate.vue'
import { SwingDetector, vibrate, type MotionSample } from './motion'
import { useMotionGate } from './useMotionGate'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const detector = new SwingDetector()
const lastPower = ref(0)
const blocked = computed(() => props.disabled || Boolean(props.state.locked))
watch(blocked, () => detector.reset(), { flush: 'sync' })

function onSample(s: MotionSample) {
  if (blocked.value || !props.sender) return
  const ev = detector.push(s)
  if (!ev) return
  const want = props.config.swingDirection ?? 'any'
  if (want !== 'any' && ev.dir !== want && !(want === 'down' && ev.dir === 'forward') && !(want === 'up' && ev.dir === 'back')) return
  props.sender.discrete('swing', { dir: ev.dir, power: Math.round(ev.power * 100) / 100 })
  lastPower.value = ev.power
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
  if (blocked.value) return
  charging.value = true
  startAt = performance.now()
  tick()
}
function holdUp() {
  if (!charging.value) return
  charging.value = false
  cancelAnimationFrame(raf)
  if (blocked.value) { charge.value = 0; return }
  const power = Math.max(0.05, charge.value)
  const dir = props.config.swingDirection === 'up' ? 'up' : 'down'
  props.sender?.discrete('swing', { dir, power: Math.round(power * 100) / 100, fallback: true })
  lastPower.value = power
  charge.value = 0
  vibrate(20)
}
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <MotionGate
    :active="gate.active.value"
    :pending="gate.pending.value"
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
      <p class="text-2xl font-black">{{ blocked ? '體感已啟用，等待開始' : config.swingDirection === 'up' ? '往上揮！' : '用力揮下去！' }}</p>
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
          @pointercancel="holdUp"
          @pointerleave="holdUp"
        >
          <span class="absolute inset-x-0 bottom-0 bg-rose-500/70" :style="{ height: `${charge * 100}%` }" />
          <span class="relative">{{ charging ? '放開出手' : '按住蓄力' }}</span>
        </button>
        <p class="text-white/70">按越久力道越大，放開就揮</p>
      </div>
    </template>
  </MotionGate>
</template>
