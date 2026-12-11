<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import Joystick from './Joystick.vue'
import MotionGate from './MotionGate.vue'
import { TiltFilter, vibrate } from './motion'
import { useMotionGate } from './useMotionGate'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const filter = new TiltFilter()
const tilt = ref({ x: 0, y: 0 })
let last = { beta: 0, gamma: 0 }
let calibrated = false
let tilted = false
const blocked = computed(() => props.disabled || Boolean(props.state.locked))

function onOrientation(beta: number, gamma: number) {
  last = { beta, gamma }
  if (!calibrated) {
    filter.calibrate(beta, gamma)
    calibrated = true
  }
  const v = filter.push(beta, gamma)
  tilt.value = v
  if (blocked.value || !props.sender) { tilted = false; return }
  props.sender.continuous('tilt', { x: v.x, y: -v.y })
  const intensity = Math.max(Math.abs(v.x), Math.abs(v.y))
  if (intensity < 0.12) tilted = false
  if (intensity >= 0.3 && !tilted) {
    tilted = true
    vibrate(25)
  }
}
const gate = useMotionGate(() => {}, onOrientation)

function recalibrate() {
  tilted = false
  filter.calibrate(last.beta, last.gamma)
}
</script>

<template>
  <MotionGate
    :active="gate.active.value"
    :checking="gate.checking.value"
    :fallback="gate.fallback.value"
    :message="gate.message.value"
    :can-use-motion="gate.canUseMotion.value"
    :safety-notice="false"
    verb="傾斜"
    @enable="gate.enable()"
    @fallback="gate.useFallback($event)"
  >
    <div class="flex h-full flex-col items-center justify-center gap-5">
      <div class="relative aspect-square w-[min(70vw,44vh)] rounded-full border-4 border-white/40 bg-white/10">
        <div
          class="absolute left-1/2 top-1/2 h-1/4 w-1/4 rounded-full bg-party-400 shadow-xl"
          :style="{ transform: `translate(calc(-50% + ${tilt.x * 150}%), calc(-50% + ${tilt.y * 150}%))` }"
        />
      </div>
      <button data-testid="calibrate" class="btn-ghost" @click="recalibrate">以目前姿勢為水平（校正）</button>
    </div>
    <template #fallback>
      <Joystick :config="config" :state="state" :sender="sender" :disabled="disabled" input-type="tilt" />
    </template>
  </MotionGate>
</template>
