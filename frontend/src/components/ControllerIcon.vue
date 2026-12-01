<script setup lang="ts">
import type { ControllerType } from '@/catalog'
import { controllerLabel } from '@/catalog'

/** 玩法說明動畫：依控制器類型播一段手機操作示意 */
defineProps<{ type: ControllerType; animate?: boolean }>()
const icon: Record<ControllerType, { emoji: string; anim: string; hint: string }> = {
  'single-button': { emoji: '👆', anim: 'animate-tap', hint: '點大按鈕' },
  'multi-button': { emoji: '🔢', anim: 'animate-tap', hint: '點選按鈕' },
  swing: { emoji: '🔨', anim: 'animate-swing', hint: '揮動手機' },
  shake: { emoji: '📳', anim: 'animate-shake', hint: '搖晃手機' },
  tilt: { emoji: '📱', anim: 'animate-tilt', hint: '傾斜手機' },
  joystick: { emoji: '🕹️', anim: 'animate-tilt', hint: '拖動搖桿' },
  'hold-release': { emoji: '✊', anim: 'animate-bob', hint: '按住再放開' },
  rhythm: { emoji: '🥁', anim: 'animate-tap', hint: '跟著節拍點' },
  touchpad: { emoji: '✍️', anim: 'animate-bob', hint: '在手機上畫' },
}
</script>

<template>
  <div class="flex flex-col items-center gap-2">
    <div class="grid h-28 w-20 place-items-center rounded-2xl border-4 border-white/80 bg-[#120c2e] text-5xl" :class="animate ? icon[type].anim : ''">
      {{ icon[type].emoji }}
    </div>
    <div class="text-sm font-bold text-white/80">{{ controllerLabel[type] }}・{{ icon[type].hint }}</div>
  </div>
</template>
