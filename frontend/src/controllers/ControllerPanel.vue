<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, type Component } from 'vue'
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
import RhythmCalibrationOverlay from './RhythmCalibrationOverlay.vue'
import { vibrate } from './motion'
import LaundryPhone from '@/games/296-laundry-rhythm/LaundryPhone.vue'
import SnowPhone from '@/games/299-snowcraft/SnowPhone.vue'
import VoyagePhone from '@/games/297-star-voyage/VoyagePhone.vue'
import KartPhone from '@/games/302-bubble-kart/KartPhone.vue'
import TwoTypesPhone from '@/games/303-two-types-online/TwoTypesPhone.vue'
import SpyPhone from '@/games/304-who-is-spy/SpyPhone.vue'
import DrawGuessPhone from '@/games/305-draw-and-guess/DrawGuessPhone.vue'
import BeautyPhone from '@/games/306-todays-beauty/BeautyPhone.vue'
import Arena1A2BPhone from '@/games/307-1a2b-arena/Arena1A2BPhone.vue'
import PartyBingoPhone from '@/games/308-party-bingo/PartyBingoPhone.vue'
import MemoryFlashPhone from '@/games/309-memory-flash/MemoryFlashPhone.vue'
import TriviaKingPhone from '@/games/310-trivia-king/TriviaKingPhone.vue'
import UltimateCodePhone from '@/games/311-ultimate-code/UltimateCodePhone.vue'
import Battle2048Phone from '@/games/312-battle-2048/Battle2048Phone.vue'
import QADuelPhone from '@/games/313-qa-duel/QADuelPhone.vue'
import TimeBombPhone from '@/games/314-time-bomb-topic/TimeBombPhone.vue'
import RhythmChainPhone from '@/games/315-rhythm-word-chain/RhythmChainPhone.vue'
import BopomofoPhone from '@/games/316-bopomofo-blitz/BopomofoPhone.vue'
import WordChainPhone from '@/games/317-word-chain-arena/WordChainPhone.vue'

const props = defineProps<{ config: ControllerConfig; state: ControllerState; sender: InputSender | null; disabled?: boolean; localSong?: () => number | undefined }>()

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
const rhythm = computed(() => Boolean(props.state.rhythmClock || props.state.phoneVisual?.kind === 'rhythm'))
const strike = ref<{ lane: number; seq: number } | null>(null)
const feedback = ref(props.state.feedback ?? null)
let seq = 0
let strikeTimer: ReturnType<typeof setTimeout> | undefined
let feedbackTimer: ReturnType<typeof setTimeout> | undefined
function pressed(lane = 0) {
  if (!rhythm.value && props.config.type !== 'rhythm') return
  strike.value = { lane, seq: ++seq }
  clearTimeout(strikeTimer)
  strikeTimer = setTimeout(() => { strike.value = null }, 300)
}
watch(() => props.state.feedback, (value) => {
  clearTimeout(feedbackTimer)
  feedback.value = value ?? null
  if (!value || props.config.voyageRoll) return
  if (value.kind === 'perfect') vibrate(24)
  else if (value.kind === 'miss') vibrate([24, 30, 24])
  else if (value.kind !== 'input') vibrate(14)
  feedbackTimer = setTimeout(() => { feedback.value = null }, 650)
})
onBeforeUnmount(() => {
  clearTimeout(strikeTimer)
  clearTimeout(feedbackTimer)
})
</script>

<template>
  <SnowPhone v-if="config.snowSling" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <KartPhone v-else-if="config.kartChase" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <TwoTypesPhone v-else-if="config.twoTypesPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <SpyPhone v-else-if="config.spyPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <DrawGuessPhone v-else-if="config.drawGuessPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <BeautyPhone v-else-if="config.beautyCam" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <Arena1A2BPhone v-else-if="config.arena1a2bPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <PartyBingoPhone v-else-if="config.partyBingoPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <MemoryFlashPhone v-else-if="config.memoryFlashPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <TriviaKingPhone v-else-if="config.triviaKingPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <UltimateCodePhone v-else-if="config.ultimateCodePad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <Battle2048Phone v-else-if="config.battle2048Pad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <QADuelPhone v-else-if="config.qaDuelPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <TimeBombPhone v-else-if="config.timeBombPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <RhythmChainPhone v-else-if="config.rhythmChainPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <BopomofoPhone v-else-if="config.bopomofoPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <WordChainPhone v-else-if="config.wordChainPad" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <VoyagePhone v-else-if="config.voyageRoll" :local-song="localSong" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <LaundryPhone v-else-if="config.laundryRing" :config="config" :state="state" :sender="sender" :disabled="disabled" />
  <RhythmCalibrationOverlay v-else-if="state.rhythmCalibrate" :key="state.rhythmCalibrate.round" :config="config" :calibration="state.rhythmCalibrate" :sender="sender" :disabled="disabled" />
  <div v-else class="relative flex h-full w-full flex-col">
    <p v-if="state.prompt" data-testid="controller-prompt" class="shrink-0 px-3 pt-2 text-center font-black leading-snug" :class="rhythm ? 'text-sm' : 'text-lg'">{{ state.prompt }}</p>
    <div v-if="state.phoneVisual && state.score" class="shrink-0 text-center text-sm font-bold text-amber-200">{{ state.score }}</div>

    <!-- 打地鼠類：直接把 9 格做成可點擊冒地鼠盤面，不重複顯示上下兩組九宮格 -->
    <div v-if="state.phoneVisual?.kind === 'mole'" class="min-h-0 flex-1">
      <PhoneMoleGrid :visual="state.phoneVisual" :sender="sender" :disabled="disabled" :locked="state.locked" />
    </div>

    <template v-else>
      <PhoneVisualPanel
        v-if="state.phoneVisual && config.type !== 'touchpad'"
        :visual="state.phoneVisual"
        :feedback="feedback"
        :rhythm-clock="state.rhythmClock"
        :strike="strike"
        :class="state.phoneVisual.kind === 'rhythm' ? 'min-h-[115px] flex-1' : 'max-h-[42vh] shrink-0 overflow-y-auto'"
      />
      <div v-if="rhythm" class="pointer-events-none grid h-9 shrink-0 place-items-center" aria-live="polite">
        <div
          v-if="feedback" :key="'grade-' + feedback.seq" data-testid="rhythm-feedback"
          :data-grade="feedback.kind" class="rhythm-result rounded-full border-2 bg-slate-950 px-4 text-lg font-black"
          :style="{ color: feedback.color, borderColor: feedback.color, boxShadow: '0 0 16px ' + feedback.color + '70' }"
        >{{ feedback.text }} <small v-if="feedback.sub" class="text-xs text-white">{{ feedback.sub }}</small></div>
        <span v-else-if="strike" :key="'tap-' + strike.seq" class="rhythm-result text-sm font-black tracking-wider text-white">{{ config.swingDirection === 'forward' ? '已偵測穿刺' : '已按下' }}</span>
      </div>
      <div class="relative" :class="state.phoneVisual?.kind === 'rhythm' ? 'shrink-0 pb-2' : 'min-h-0 flex-1'">
        <component :is="current" :config="config" :state="state" :sender="sender" :disabled="disabled" @strike="pressed" />
        <div v-if="strike" :key="strike.seq" data-testid="rhythm-tap-flash" :data-lane="strike.lane" aria-hidden="true" class="rhythm-impact pointer-events-none absolute inset-1 rounded-3xl" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.rhythm-impact { animation: rhythm-impact 300ms ease-out both; border: 3px solid #d5fbff; }
.rhythm-result { animation: rhythm-result 190ms cubic-bezier(.18,.8,.3,1.32) both; }
@keyframes rhythm-impact {
  0% { opacity: 1; box-shadow: inset 0 0 32px #8af3ffc0, 0 0 18px #67e8f9; }
  100% { opacity: 0; transform: scale(1.025); box-shadow: inset 0 0 0 #8af3ff00; }
}
@keyframes rhythm-result { from { transform: scale(.75); } to { transform: scale(1); } }
@media (prefers-reduced-motion: reduce) { .rhythm-impact, .rhythm-result { animation: none; } }
</style>
