<script setup lang="ts">
import { computed } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import type { TwoTypesPlayerView } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const view = computed(() => (props.state.twoTypesView as TwoTypesPlayerView | undefined) ?? null)
const canAct = computed(() => !props.disabled && !!props.sender && view.value?.phase === 'answering' && !view.value?.myChoice)

function choose(choice: 'A' | 'B') {
  if (!canAct.value) return
  props.sender?.discrete('choose', { choice })
}

function reroll() {
  if (props.disabled || !props.sender || !view.value?.isSubject || view.value.phase !== 'answering' || view.value.rerollsLeft <= 0) return
  props.sender?.discrete('reroll', {})
}
</script>

<template>
  <div class="flex h-full w-full flex-col gap-2 overflow-y-auto bg-gradient-to-b from-[#1e1238] via-[#191432] to-[#0f172a] p-2.5 text-white sm:gap-3 sm:p-4">
    <div v-if="!view" class="grid flex-1 place-items-center text-center text-lg font-bold text-white/70">
      正在準備題目…
    </div>
    <template v-else>
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black tracking-wide">
        <span class="rounded-full bg-white/15 px-3 py-1">第 {{ view.round }}/{{ view.totalRounds }} 題・{{ view.category }}</span>
        <span class="rounded-full bg-amber-400/20 px-3 py-1 text-amber-200">{{ view.score }} 分</span>
        <span v-if="view.phase === 'answering'" class="rounded-full px-3 py-1" :class="view.remainingSec <= 5 ? 'bg-rose-500/80 text-white' : 'bg-cyan-500/20 text-cyan-200'">
          {{ view.remainingSec }}s
        </span>
      </div>

      <div
        class="shrink-0 rounded-2xl border px-3 py-2 text-center sm:px-4 sm:py-3"
        :class="view.isSubject ? 'border-amber-300/70 bg-amber-400/15' : 'border-cyan-300/40 bg-cyan-400/10'"
      >
        <div class="text-xs font-black sm:text-sm" :class="view.isSubject ? 'text-amber-200' : 'text-cyan-200'">
          <template v-if="view.isSubject">👑 本題你是主角！選你的真實想法</template>
          <template v-else>🎯 猜猜「{{ view.subjectName }}」會選哪一個？</template>
        </div>
        <div class="mt-0.5 text-[clamp(1rem,3.6vw,1.3rem)] font-black leading-snug">{{ view.question }}</div>
      </div>

      <div class="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
        <button
          type="button"
          data-testid="tt-choice-a"
          class="relative flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-3xl border-4 px-3 py-2.5 text-center font-black transition active:scale-[0.98] sm:min-h-[84px] sm:px-4 sm:py-3.5"
          :class="[
            view.phase !== 'answering' && view.subjectChoice === 'A'
              ? 'border-amber-300 bg-rose-500/90 shadow-lg shadow-amber-400/30'
              : view.myChoice === 'A'
                ? 'border-white bg-rose-500/85'
                : 'border-rose-300/50 bg-rose-500/30',
            !canAct && view.myChoice !== 'A' ? 'opacity-65' : '',
          ]"
          :disabled="!canAct"
          @click="choose('A')"
        >
          <span class="rounded-full bg-black/25 px-3 py-0.5 text-[11px] font-bold leading-tight tracking-widest text-white/90">選項 A</span>
          <span class="text-[clamp(1rem,3.2vw,1.45rem)] leading-snug">{{ view.optionA }}</span>
          <span v-if="view.myChoice === 'A'" class="rounded-full bg-black/30 px-3 py-0.5 text-xs">已選 A</span>
          <span v-if="view.phase !== 'answering' && view.subjectChoice === 'A'" class="absolute right-3 top-2.5 rounded-full bg-amber-300 px-2.5 py-0.5 text-xs text-slate-900">👑 主角</span>
        </button>

        <button
          type="button"
          data-testid="tt-choice-b"
          class="relative flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-3xl border-4 px-3 py-2.5 text-center font-black transition active:scale-[0.98] sm:min-h-[84px] sm:px-4 sm:py-3.5"
          :class="[
            view.phase !== 'answering' && view.subjectChoice === 'B'
              ? 'border-amber-300 bg-cyan-500/90 shadow-lg shadow-amber-400/30'
              : view.myChoice === 'B'
                ? 'border-white bg-cyan-500/85'
                : 'border-cyan-300/50 bg-cyan-500/30',
            !canAct && view.myChoice !== 'B' ? 'opacity-65' : '',
          ]"
          :disabled="!canAct"
          @click="choose('B')"
        >
          <span class="rounded-full bg-black/25 px-3 py-0.5 text-[11px] font-bold leading-tight tracking-widest text-white/90">選項 B</span>
          <span class="text-[clamp(1rem,3.2vw,1.45rem)] leading-snug">{{ view.optionB }}</span>
          <span v-if="view.myChoice === 'B'" class="rounded-full bg-black/30 px-3 py-0.5 text-xs">已選 B</span>
          <span v-if="view.phase !== 'answering' && view.subjectChoice === 'B'" class="absolute right-3 top-2.5 rounded-full bg-amber-300 px-2.5 py-0.5 text-xs text-slate-900">👑 主角</span>
        </button>
      </div>

      <div class="shrink-0">
        <button
          v-if="view.phase === 'answering' && view.isSubject"
          type="button"
          data-testid="tt-reroll"
          class="w-full rounded-2xl border border-amber-300/60 bg-amber-400/20 py-3 text-base font-black text-amber-100 disabled:opacity-40"
          :disabled="disabled || view.rerollsLeft <= 0"
          @click="reroll"
        >
          🔄 換一題（剩 {{ view.rerollsLeft }} 次）
        </button>
        <div v-else-if="view.phase === 'answering' && view.myChoice" class="rounded-2xl bg-white/10 py-3 text-center text-sm font-bold text-white/85">
          ✅ 已鎖定選擇，等待其他人作答（{{ view.answeredCount }}/{{ view.totalPlayers }}）
        </div>
        <div v-else-if="view.phase === 'reveal'" class="rounded-2xl px-4 py-3 text-center font-black" :class="view.correct === true ? 'bg-emerald-500/80' : view.correct === false ? 'bg-rose-500/70' : 'bg-amber-500/70'">
          <template v-if="view.subjectChoice === null && view.earnedPoints > 0">主角沒有選答案，你直接得 {{ view.earnedPoints }} 分</template>
          <template v-else-if="view.subjectChoice === null && view.duel && view.isSubject">你沒有在時間內選答案；對手有作答就直接得分</template>
          <template v-else-if="view.subjectChoice === null">主角未及時作答，本題不計分</template>
          <template v-else-if="view.isSubject && view.duel">兩人局：主角這題不得分</template>
          <template v-else-if="view.isSubject">主角得猜題者平均 +{{ view.earnedPoints }} 分</template>
          <template v-else-if="view.correct">🎉 猜對了！+{{ view.earnedPoints }} 分</template>
          <template v-else>😅 猜錯了！主角選的是 {{ view.subjectChoice }}</template>
        </div>
      </div>
    </template>
  </div>
</template>
