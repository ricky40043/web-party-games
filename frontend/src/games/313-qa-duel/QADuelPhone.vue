<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import type { QADuelPlayerView } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const LETTERS = ['A', 'B', 'C', 'D'] as const
const OPT_ACCENT = [
  'border-rose-400/55 bg-rose-500/20',
  'border-sky-400/55 bg-sky-500/20',
  'border-amber-400/55 bg-amber-500/20',
  'border-violet-400/55 bg-violet-500/20',
] as const

const view = computed(() => (props.state.qaDuelView as QADuelPlayerView | undefined) ?? null)
const localPicked = ref<{ round: number; index: number } | null>(null)

watch(
  () => [view.value?.round, view.value?.phase] as const,
  ([round, phase]) => {
    if (phase !== 'answering' || (localPicked.value && localPicked.value.round !== round)) {
      localPicked.value = null
    }
  },
)

const effectiveChoice = computed(() => {
  const v = view.value
  if (!v) return null
  if (v.myChoice !== null) return v.myChoice
  if (v.phase === 'answering' && localPicked.value?.round === v.round) {
    return localPicked.value.index
  }
  return null
})

const canAnswer = computed(() => (
  !props.disabled
  && Boolean(props.sender)
  && view.value?.phase === 'answering'
  && effectiveChoice.value === null
))

const timerPct = computed(() => {
  if (!view.value || view.value.answerSeconds <= 0) return 0
  if (view.value.phase !== 'answering') {
    return Math.max(0, Math.min(100, (view.value.revealRemainingSec / 4) * 100))
  }
  return Math.max(0, Math.min(100, (view.value.remainingSec / view.value.answerSeconds) * 100))
})

function submit(index: number) {
  if (!canAnswer.value || !view.value) return
  localPicked.value = { round: view.value.round, index }
  props.sender?.discrete('answer', { choiceIndex: index })
}

function optionClass(idx: number): string {
  const v = view.value
  if (!v) return OPT_ACCENT[idx]
  const picked = effectiveChoice.value
  if (v.phase !== 'answering') {
    if (v.correctIndex === idx) {
      return 'border-emerald-300 bg-emerald-500/80 shadow-lg shadow-emerald-400/30'
    }
    if (v.myChoice === idx && v.correctIndex !== idx) {
      return 'border-rose-300 bg-rose-600/75 opacity-95'
    }
    return 'border-white/15 bg-white/5 opacity-45'
  }
  if (picked === idx) {
    return 'border-cyan-200 bg-cyan-500/75 shadow-lg shadow-cyan-400/30'
  }
  if (picked !== null) {
    return 'border-white/15 bg-white/5 opacity-45'
  }
  return `${OPT_ACCENT[idx]} active:scale-[0.98]`
}
</script>

<template>
  <div class="flex h-full w-full flex-col gap-2.5 bg-gradient-to-b from-[#0e1735] via-[#1c1038] to-[#090d1f] p-3.5 text-white">
    <div v-if="!view" class="grid flex-1 place-items-center text-center">
      <div class="rounded-3xl border border-white/15 bg-white/10 px-6 py-8">
        <div class="text-4xl">⚡</div>
        <div class="mt-2 text-lg font-black">準備出題中…</div>
        <div class="mt-1 text-xs font-bold text-white/65">請準備搶答，首位答對 +50 閃電獎</div>
      </div>
    </div>

    <template v-else>
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black">
        <div class="flex min-w-0 items-center gap-1.5">
          <span class="shrink-0 rounded-full bg-white/15 px-2.5 py-1">Q{{ view.round }}/{{ view.totalRounds }}</span>
          <span
            v-if="view.teamMode && view.myTeam"
            data-testid="qa-team-badge"
            class="shrink-0 rounded-full px-2.5 py-1"
            :class="view.myTeam === 'red' ? 'bg-rose-500/80 text-white' : 'bg-sky-500/80 text-white'"
          >
            {{ view.myTeam === 'red' ? '🔴 紅隊' : '🔵 藍隊' }}
          </span>
          <span class="truncate rounded-full bg-amber-400/20 px-2.5 py-1 text-amber-200">{{ view.categoryLabel }}</span>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          <span data-testid="qa-score" class="rounded-full bg-amber-400/20 px-2.5 py-1 text-amber-200">{{ view.score }} 分</span>
          <span
            data-testid="qa-timer"
            class="min-w-[44px] rounded-full px-2.5 py-1 text-center"
            :class="view.phase === 'answering' && view.remainingSec <= 5 ? 'bg-rose-500 text-white' : 'bg-cyan-500/25 text-cyan-200'"
          >
            {{ view.phase === 'answering' ? `${view.remainingSec}s` : `${view.revealRemainingSec}s` }}
          </span>
        </div>
      </div>

      <div class="h-2 shrink-0 overflow-hidden rounded-full bg-white/10">
        <div
          class="h-full rounded-full transition-all duration-300"
          :class="view.phase !== 'answering'
            ? 'bg-emerald-400'
            : view.remainingSec <= 5
              ? 'bg-rose-500'
              : 'bg-gradient-to-r from-cyan-400 via-amber-300 to-rose-400'"
          :style="{ width: `${timerPct}%` }"
        />
      </div>

      <div v-if="view.teamMode" class="flex shrink-0 items-center justify-between gap-2 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-black">
        <span class="text-rose-300">🔴 紅隊 {{ view.redScore }}</span>
        <span class="text-white/50">VS</span>
        <span class="text-sky-300">{{ view.blueScore }} 藍隊 🔵</span>
      </div>

      <div class="shrink-0 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-3 text-center">
        <div class="flex items-center justify-center gap-2 text-[11px] font-bold text-amber-200/90">
          <span>⚡ 首位答對 +50</span>
          <span>・</span>
          <span>{{ view.difficultyLabel }}</span>
        </div>
        <div data-testid="qa-question" class="mt-1 text-base font-black leading-snug sm:text-lg">{{ view.question }}</div>
      </div>

      <div class="grid min-h-0 flex-1 grid-rows-4 gap-2">
        <button
          v-for="(opt, idx) in view.options"
          :key="idx"
          type="button"
          :data-testid="`qa-opt-${idx}`"
          class="relative flex items-center gap-3 rounded-2xl border-2 px-3.5 py-2 text-left font-black transition"
          :class="optionClass(idx)"
          :disabled="!canAnswer"
          @pointerdown.prevent="submit(idx)"
          @click="submit(idx)"
        >
          <span class="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-black/30 text-sm font-black">{{ LETTERS[idx] }}</span>
          <span class="min-w-0 flex-1 text-sm leading-tight sm:text-base">{{ opt }}</span>
          <span v-if="view.phase !== 'answering' && view.correctIndex === idx" class="shrink-0 rounded-full bg-black/30 px-2 py-0.5 text-xs">✓ 正解</span>
          <span v-else-if="view.phase === 'answering' && effectiveChoice === idx" class="shrink-0 rounded-full bg-black/30 px-2 py-0.5 text-xs">已鎖定</span>
          <span v-else-if="view.phase !== 'answering' && view.myChoice === idx" class="shrink-0 rounded-full bg-black/30 px-2 py-0.5 text-xs">你的答案</span>
        </button>
      </div>

      <div class="shrink-0">
        <div
          v-if="view.phase === 'answering' && effectiveChoice === null"
          class="rounded-2xl bg-white/10 py-2.5 text-center text-xs font-extrabold text-cyan-100"
        >
          快搶答！已作答 {{ view.answeredCount }} / {{ view.totalPlayers }} 人
        </div>
        <div
          v-else-if="view.phase === 'answering' && effectiveChoice !== null"
          data-testid="qa-locked"
          class="rounded-2xl border border-cyan-300/40 bg-cyan-500/20 py-2.5 text-center text-xs font-extrabold text-cyan-100"
        >
          🔒 已鎖定 {{ LETTERS[effectiveChoice] }}，等待揭曉（{{ view.answeredCount }}/{{ view.totalPlayers }}）
        </div>
        <div
          v-else
          data-testid="qa-reveal-banner"
          class="rounded-2xl px-3 py-2.5 text-center text-sm font-black"
          :class="view.isFirstCorrect
            ? 'bg-amber-400 text-slate-950'
            : view.isCorrect
              ? 'bg-emerald-500/90 text-white'
              : 'bg-rose-500/80 text-white'"
        >
          <template v-if="view.isFirstCorrect">⚡ 閃電首答！+{{ view.earnedPoints }} 分</template>
          <template v-else-if="view.isCorrect">🎉 答對了！+{{ view.earnedPoints }} 分</template>
          <template v-else-if="view.myChoice !== null">😅 答錯了，正解是 {{ view.correctIndex !== null ? LETTERS[view.correctIndex] : '' }}・{{ view.correctText }}</template>
          <template v-else>⏰ 未作答，正解是 {{ view.correctIndex !== null ? LETTERS[view.correctIndex] : '' }}・{{ view.correctText }}</template>
        </div>
      </div>
    </template>
  </div>
</template>
