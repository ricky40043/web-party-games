<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import MotionGate from './MotionGate.vue'
import { ShakeDetector, vibrate, type MotionSample } from './motion'
import { useMotionGate } from './useMotionGate'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()
const detector = new ShakeDetector()
const shakes = ref(0)
const blocked = computed(() => props.disabled || Boolean(props.state.locked))
watch(blocked, () => detector.reset(), { flush: 'sync' })

function onSample(s: MotionSample) {
  if (blocked.value || !props.sender) return
  const ev = detector.push(s)
  if (!ev) return
  props.sender.discrete('shake', { power: Math.round(ev.power * 100) / 100 })
  shakes.value++
  vibrate(6)
}
const gate = useMotionGate(onSample)

// 觸控替代：連打按鈕，每下當作中等力道的一次搖晃
function mash(e: PointerEvent) {
  e.preventDefault()
  if (blocked.value) return
  props.sender?.discrete('shake', { power: 0.6, fallback: true })
  shakes.value++
  vibrate(6)
}
</script>

<template>
  <MotionGate
    :active="gate.active.value"
    :pending="gate.pending.value"
    :fallback="gate.fallback.value"
    :message="gate.message.value"
    :can-use-motion="gate.support === 'ok' || gate.support === 'needs-permission'"
    :safety-notice="config.safetyNotice !== false"
    verb="搖晃"
    @enable="gate.enable()"
    @fallback="gate.useFallback($event)"
  >
    <div class="flex h-full flex-col items-center justify-center gap-4 text-center">
      <div class="text-8xl" :class="blocked ? 'opacity-40' : 'animate-shake'">📱</div>
      <p class="text-2xl font-black">{{ blocked ? '體感已啟用，等待開始' : '用力搖！' }}</p>
      <p class="text-white/60">已搖 {{ shakes }} 下</p>
    </div>
    <template #fallback>
      <div class="flex h-full items-center justify-center p-6">
        <button
          data-testid="btn-shake"
          class="pad-surface aspect-square w-[min(74vw,50vh)] rounded-full border-[8px] border-white/80 bg-party-400 text-3xl font-black text-[#2a1a00] active:scale-95"
          :class="blocked ? 'opacity-40' : ''"
          @pointerdown="mash"
          @contextmenu.prevent
        >
          連打！
        </button>
      </div>
    </template>
  </MotionGate>
</template>
