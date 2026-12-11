<script setup lang="ts">
import { computed, type Component } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import HoldRelease from './HoldRelease.vue'
import Joystick from './Joystick.vue'
import MultiButton from './MultiButton.vue'
import RhythmPad from './RhythmPad.vue'
import ShakeController from './ShakeController.vue'
import SingleButton from './SingleButton.vue'
import SwipeDirection from './SwipeDirection.vue'
import SwingController from './SwingController.vue'
import TiltController from './TiltController.vue'
import Touchpad from './Touchpad.vue'
import PhoneMoleGrid from './PhoneMoleGrid.vue'
import PhoneVisualPanel from './PhoneVisualPanel.vue'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean }>()

const components: Record<ControllerConfig['type'], Component> = {
  'single-button': SingleButton,
  'multi-button': MultiButton,
  swing: SwingController,
  shake: ShakeController,
  tilt: TiltController,
  joystick: Joystick,
  'hold-release': HoldRelease,
  rhythm: RhythmPad,
  touchpad: Touchpad,
}
const current = computed(() => props.config.type === 'multi-button' && props.config.swipeRepeatMs !== undefined
  ? SwipeDirection : components[props.config.type])
</script>

<template>
  <div class="flex h-full w-full flex-col">
    <p v-if="state.prompt" data-testid="controller-prompt" class="px-4 pt-2 text-center text-lg font-black leading-snug">{{ state.prompt }}</p>
    <div v-if="state.phoneVisual && state.score" class="shrink-0 text-center text-sm font-bold text-amber-200">{{ state.score }}</div>

    <!-- 打地鼠類：直接把 9 格做成可點擊冒地鼠盤面，不重複顯示上下兩組九宮格 -->
    <div v-if="state.phoneVisual?.kind === 'mole'" class="min-h-0 flex-1">
      <PhoneMoleGrid :visual="state.phoneVisual" :sender="sender" :disabled="disabled" :locked="state.locked" />
    </div>

    <template v-else>
      <PhoneVisualPanel
        v-if="state.phoneVisual && config.type !== 'touchpad'"
        :visual="state.phoneVisual"
        :feedback="state.feedback"
        :class="state.phoneVisual.kind === 'rhythm' ? 'min-h-[200px] flex-1' : 'max-h-[42vh] shrink-0 overflow-y-auto'"
      />
      <div :class="state.phoneVisual?.kind === 'rhythm' ? 'shrink-0 pb-3 pt-1' : 'min-h-0 flex-1'">
        <component :is="current" :config="config" :state="state" :sender="sender" :disabled="disabled" />
      </div>
    </template>
  </div>
</template>
