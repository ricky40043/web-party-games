<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import type { TriviaKingPlayerView } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const OPTION_LETTERS = ['A', 'B', 'C', 'D']
const OPTION_BASE_STYLES = [
  { border: 'rgba(244,63,94,0.6)', bg: 'rgba(244,63,94,0.22)', badge: '#f43f5e' },
  { border: 'rgba(56,189,248,0.6)', bg: 'rgba(14,165,233,0.22)', badge: '#0ea5e9' },
  { border: 'rgba(250,204,21,0.6)', bg: 'rgba(234,179,8,0.22)', badge: '#eab308' },
  { border: 'rgba(168,85,247,0.6)', bg: 'rgba(168,85,247,0.22)', badge: '#a855f7' },
]

const view = computed(() => (props.state.triviaKingView as TriviaKingPlayerView | undefined) ?? null)
const localPicked = ref<number | null>(null)

watch(
  () => [view.value?.round, view.value?.phase],
  ([round, phase], prev) => {
    if (!prev || round !== prev[0] || phase === 'reveal' || phase === 'finished') {
      localPicked.value = null
    }
  },
)

const effectiveChoice = computed(() => view.value?.myChoice ?? localPicked.value)
const canAnswer = computed(
  () =>
    !props.disabled &&
    !!props.sender &&
    view.value?.phase === 'answering' &&
    effectiveChoice.value === null,
)
const isRevealed = computed(() => view.value?.phase === 'reveal' || view.value?.phase === 'finished')
const progressPct = computed(() => {
  if (!view.value || view.value.answerSeconds <= 0) return 0
  return Math.max(0, Math.min(100, (view.value.remainingSec / view.value.answerSeconds) * 100))
})

function choose(idx: number) {
  if (!canAnswer.value || !props.sender) return
  localPicked.value = idx
  props.sender.discrete('answer', { optionIndex: idx })
}

function optionCardStyle(idx: number) {
  const base = OPTION_BASE_STYLES[idx % 4]
  const v = view.value
  if (!v) return { borderColor: base.border, background: base.bg }
  if (isRevealed.value && v.correctIndex !== null) {
    if (idx === v.correctIndex) {
      return {
        borderColor: '#34d399',
        background: 'linear-gradient(135deg, rgba(16,185,129,0.58), rgba(5,150,105,0.45))',
        boxShadow: '0 0 18px rgba(52,211,153,0.45)',
      }
    }
    if (effectiveChoice.value === idx) {
      return {
        borderColor: '#fb7185',
        background: 'rgba(225,29,72,0.45)',
      }
    }
    return {
      borderColor: 'rgba(255,255,255,0.16)',
      background: 'rgba(15,23,42,0.45)',
      opacity: '0.6',
    }
  }
  if (effectiveChoice.value === idx) {
    return {
      borderColor: '#ffffff',
      background: base.badge,
      boxShadow: '0 0 16px rgba(255,255,255,0.35)',
    }
  }
  return { borderColor: base.border, background: base.bg }
}
</script>

<template>
  <div class="flex h-full w-full flex-col gap-3 overflow-y-auto bg-gradient-to-b from-[#0e1735] via-[#1c1340] to-[#0b1021] p-4 text-white">
    <div v-if="!view" class="grid flex-1 place-items-center text-center text-lg font-bold text-white/75">
      🧠 正在準備冷知識題目…
    </div>
    <template v-else>
      <!-- 頂部狀態列 -->
      <div class="flex items-center justify-between gap-2 text-xs font-black">
        <span class="rounded-full bg-white/15 px-3 py-1">第 {{ view.round }}/{{ view.totalRounds }} 題</span>
        <span class="truncate rounded-full bg-cyan-500/20 px-3 py-1 text-cyan-200">{{ view.category }}</span>
        <span class="rounded-full bg-amber-400/20 px-3 py-1 text-amber-200">{{ view.score }} 分</span>
      </div>

      <!-- 倒數進度條與連擊狀態 -->
      <div class="flex items-center gap-2">
        <div class="h-2.5 flex-1 overflow-hidden rounded-full bg-white/15">
          <div
            class="h-full rounded-full transition-all duration-300"
            :style="{
              width: isRevealed ? '100%' : `${progressPct}%`,
              background: isRevealed
                ? '#34d399'
                : view.remainingSec <= 5
                  ? '#fb7185'
                  : 'linear-gradient(90deg, #38bdf8, #a855f7)',
            }"
          />
        </div>
        <span
          class="min-w-[46px] rounded-full px-2.5 py-0.5 text-center text-xs font-black"
          :class="view.phase === 'answering' && view.remainingSec <= 5 ? 'bg-rose-500 text-white' : 'bg-white/15 text-white'"
        >
          {{ view.phase === 'answering' ? `${view.remainingSec}s` : '揭曉' }}
        </span>
        <span
          v-if="view.combo >= 2"
          class="rounded-full bg-orange-500/30 px-2.5 py-0.5 text-xs font-black text-amber-200 ring-1 ring-amber-300/60"
        >
          {{ view.isComboLeader ? '👑 ' : '🔥 ' }}{{ view.combo }} 連擊
        </span>
      </div>

      <!-- 題目區 -->
      <div class="rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-center shadow-lg">
        <div class="text-lg font-black leading-snug text-white">{{ view.question }}</div>
      </div>

      <!-- 四選一作答區 -->
      <div class="grid min-h-0 flex-1 grid-cols-1 gap-2.5">
        <button
          v-for="(opt, idx) in view.options"
          :key="idx"
          type="button"
          :data-testid="`tk-opt-${idx}`"
          class="relative flex items-center gap-3 rounded-2xl border-2 px-3.5 py-3 text-left font-bold transition active:scale-[0.98]"
          :style="optionCardStyle(idx)"
          :disabled="!canAnswer"
          @pointerdown.prevent="choose(idx)"
          @click="choose(idx)"
        >
          <span
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm font-black text-white shadow"
            :style="{
              background:
                isRevealed && view.correctIndex === idx
                  ? '#10b981'
                  : OPTION_BASE_STYLES[idx % 4].badge,
            }"
          >
            {{ OPTION_LETTERS[idx] }}
          </span>
          <span class="min-w-0 flex-1 text-base font-black leading-tight text-white">{{ opt }}</span>
          <span
            v-if="isRevealed && view.votePercents"
            class="shrink-0 rounded-full bg-black/35 px-2.5 py-0.5 text-xs font-black text-white"
          >
            {{ view.votePercents[idx] }}%
          </span>
          <span
            v-else-if="effectiveChoice === idx"
            class="shrink-0 rounded-full bg-black/35 px-2.5 py-0.5 text-xs font-black text-white"
          >
            已選
          </span>
        </button>
      </div>

      <!-- 底部回饋與詳解 -->
      <div class="shrink-0">
        <div
          v-if="view.phase === 'answering' && effectiveChoice !== null"
          class="rounded-2xl bg-cyan-500/20 px-4 py-2.5 text-center text-sm font-bold text-cyan-100 ring-1 ring-cyan-300/35"
        >
          ✅ 已鎖定答案 {{ OPTION_LETTERS[effectiveChoice] }}，等待揭曉（{{ view.answeredCount }}/{{ view.totalPlayers }}）
        </div>
        <div
          v-else-if="view.phase === 'answering'"
          class="rounded-2xl bg-white/10 px-4 py-2.5 text-center text-sm font-bold text-white/80"
        >
          快選答案！越快答對速度加成越高 ⚡
        </div>
        <div
          v-else
          class="rounded-2xl border px-3.5 py-2.5 text-center"
          :class="view.myCorrect ? 'border-emerald-300/60 bg-emerald-500/25' : 'border-rose-300/50 bg-rose-500/20'"
        >
          <div class="text-sm font-black">
            <template v-if="view.myCorrect">
              🎉 答對了！+{{ view.earnedPoints }} 分（速度 +{{ view.lastSpeedBonus }}<template v-if="view.lastComboBonus > 0">・連擊 +{{ view.lastComboBonus }}</template>）
            </template>
            <template v-else-if="effectiveChoice === null">
              ⏰ 未在時間內作答！正解：{{ view.correctIndex !== null ? OPTION_LETTERS[view.correctIndex] : '' }}
            </template>
            <template v-else>
              😅 答錯了！正解：{{ view.correctIndex !== null ? OPTION_LETTERS[view.correctIndex] : '' }}
            </template>
          </div>
          <div v-if="view.isComboLeader" class="mt-1 text-xs font-black text-amber-200">
            👑 你是目前的連擊王（{{ view.combo }} 連擊）！
          </div>
          <div v-if="view.explanation" class="mt-1 text-xs leading-relaxed text-white/90">
            💡 {{ view.explanation }}
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
