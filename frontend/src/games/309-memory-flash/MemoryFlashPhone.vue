<script setup lang="ts">
import { computed } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import type { MemoryPlayerView } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const LABELS = ['A', 'B', 'C', 'D'] as const
const OPT_COLORS = [
  { border: '#fb7185', bg: 'rgba(244,63,94,0.28)', badge: '#f43f5e' },
  { border: '#60a5fa', bg: 'rgba(59,130,246,0.28)', badge: '#3b82f6' },
  { border: '#34d399', bg: 'rgba(16,185,129,0.28)', badge: '#10b981' },
  { border: '#fbbf24', bg: 'rgba(245,158,11,0.28)', badge: '#f59e0b' },
] as const

const view = computed(() => (props.state.memoryFlashView as MemoryPlayerView | undefined) ?? null)
const canAnswer = computed(
  () =>
    !props.disabled &&
    !!props.sender &&
    view.value?.phase === 'answering' &&
    view.value.myChoice === null,
)

const observePct = computed(() => {
  if (!view.value) return 0
  const total = Math.max(1, view.value.observeSeconds)
  return Math.max(0, Math.min(100, (view.value.remainingSec / total) * 100))
})

function choose(index: number) {
  if (!canAnswer.value) return
  props.sender?.discrete('answer', { index })
}

function optionStyle(index: number) {
  const v = view.value
  const pal = OPT_COLORS[index] ?? OPT_COLORS[0]
  if (!v) return {}
  if (v.phase === 'reveal' || v.phase === 'finished') {
    if (v.correctIndex === index) {
      return {
        borderColor: '#fde047',
        background: 'rgba(16,185,129,0.85)',
        boxShadow: '0 0 20px rgba(250,204,21,0.45)',
        opacity: '1',
      }
    }
    if (v.myChoice === index && v.correctIndex !== index) {
      return {
        borderColor: '#fb7185',
        background: 'rgba(225,29,72,0.75)',
        opacity: '0.95',
      }
    }
    return {
      borderColor: 'rgba(255,255,255,0.18)',
      background: 'rgba(15,23,42,0.45)',
      opacity: '0.5',
    }
  }
  if (v.myChoice === index) {
    return {
      borderColor: '#ffffff',
      background: pal.badge,
      boxShadow: `0 0 18px ${pal.border}`,
      opacity: '1',
    }
  }
  if (v.myChoice !== null) {
    return {
      borderColor: pal.border,
      background: 'rgba(15,23,42,0.42)',
      opacity: '0.52',
    }
  }
  return {
    borderColor: pal.border,
    background: pal.bg,
    opacity: '1',
  }
}
</script>

<template>
  <div
    class="flex h-full w-full flex-col gap-3 p-4 text-white"
    style="background: linear-gradient(180deg, #171236 0%, #0f172a 60%, #091326 100%); box-sizing: border-box;"
  >
    <div v-if="!view" class="grid flex-1 place-items-center text-center text-lg font-bold text-white/75">
      正在準備記憶場景…
    </div>

    <template v-else>
      <!-- 頂部狀態列 -->
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black">
        <span
          class="rounded-full px-3 py-1"
          style="background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.18);"
        >
          第 {{ view.round }}/{{ view.totalRounds }} 場景
        </span>
        <span
          class="rounded-full px-3 py-1"
          style="background: rgba(251,191,36,0.2); color: #fde68a;"
        >
          {{ view.score }} 分<template v-if="view.streak >= 2">・🔥{{ view.streak }}</template>
        </span>
        <span
          class="rounded-full px-3 py-1"
          :style="view.remainingSec <= 3 && view.phase !== 'reveal'
            ? 'background: #e11d48; color: #fff;'
            : 'background: rgba(56,189,248,0.22); color: #bae6fd;'"
        >
          {{ view.phase === 'reveal' ? '揭曉中' : `${view.remainingSec}s` }}
        </span>
      </div>

      <!-- 觀察階段 -->
      <div
        v-if="view.phase === 'observing'"
        data-testid="mf-observing"
        class="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 rounded-3xl p-6 text-center"
        style="background: rgba(30,41,59,0.68); border: 2px solid rgba(56,189,248,0.45);"
      >
        <div
          class="rounded-full px-4 py-1.5 text-sm font-black"
          :style="{ background: view.sceneAccent + '33', color: '#fef08a', border: `1px solid ${view.sceneAccent}` }"
        >
          {{ view.sceneTheme }}
        </div>
        <div class="text-5xl">👀</div>
        <div class="text-2xl font-black tracking-wide">
          {{ view.sceneTitle }}
        </div>
        <p class="max-w-xs text-base font-bold leading-relaxed text-sky-100">
          快盯緊大螢幕！記住物品顏色、數量、位置與時鐘時間，稍後立刻出題搶答！
        </p>
        <div class="text-5xl font-black tabular-nums text-amber-300">
          {{ view.remainingSec }}
        </div>
        <div class="h-3 w-full max-w-xs overflow-hidden rounded-full bg-white/15">
          <div
            class="h-full rounded-full transition-all duration-300"
            :style="{ width: `${observePct}%`, background: 'linear-gradient(90deg,#38bdf8,#facc15)' }"
          />
        </div>
      </div>

      <!-- 答題 / 揭曉階段 -->
      <template v-else>
        <div
          class="shrink-0 rounded-2xl px-4 py-3 text-center"
          style="background: rgba(30,41,59,0.78); border: 1.5px solid rgba(148,163,184,0.35);"
        >
          <div class="text-xs font-black tracking-widest text-cyan-300">
            {{ view.sceneTitle }} ・ 第 {{ view.questionIndex }} / {{ view.questionsPerRound }} 題
          </div>
          <div class="mt-1.5 text-lg font-black leading-snug text-white">
            {{ view.prompt }}
          </div>
        </div>

        <div class="grid min-h-0 flex-1 grid-rows-4 gap-2.5">
          <button
            v-for="(opt, idx) in view.options"
            :key="idx"
            type="button"
            :data-testid="`mf-opt-${idx}`"
            class="relative flex items-center gap-3 rounded-2xl border-[3px] px-4 py-2 text-left font-black transition active:scale-[0.98]"
            :style="optionStyle(idx)"
            :disabled="!canAnswer"
            @click="choose(idx)"
          >
            <span
              class="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-base font-black text-white"
              :style="{ background: (OPT_COLORS[idx] ?? OPT_COLORS[0]).badge }"
            >
              {{ LABELS[idx] }}
            </span>
            <span class="flex-1 text-lg leading-tight">{{ opt }}</span>
            <span
              v-if="view.phase === 'reveal' && view.correctIndex === idx"
              class="shrink-0 rounded-full bg-amber-300 px-2.5 py-0.5 text-xs font-black text-slate-900"
            >
              正解
            </span>
            <span
              v-else-if="view.myChoice === idx"
              class="shrink-0 rounded-full bg-black/35 px-2.5 py-0.5 text-xs font-black text-white"
            >
              {{ view.phase === 'reveal' ? '你的選擇' : '已選' }}
            </span>
          </button>
        </div>

        <div class="shrink-0">
          <div
            v-if="view.phase === 'answering' && view.myChoice !== null"
            data-testid="mf-locked"
            class="rounded-2xl py-2.5 text-center text-sm font-black text-cyan-100"
            style="background: rgba(14,165,233,0.24); border: 1px solid rgba(56,189,248,0.45);"
          >
            已鎖定答案，等待其他玩家（{{ view.answeredCount }}/{{ view.onlineCount }}）
          </div>
          <div
            v-else-if="view.phase === 'answering'"
            class="rounded-2xl py-2.5 text-center text-sm font-bold text-white/75"
            style="background: rgba(255,255,255,0.08);"
          >
            越快答對分數越高！（100–150 分）
          </div>
          <div
            v-else-if="view.phase === 'reveal'"
            data-testid="mf-reveal"
            class="rounded-2xl px-4 py-2.5 text-center font-black"
            :style="view.lastCorrect
              ? 'background: rgba(16,185,129,0.85); color: #fff;'
              : 'background: rgba(225,29,72,0.78); color: #fff;'"
          >
            <div class="text-base">
              <template v-if="view.lastCorrect">🎉 答對了！+{{ view.lastEarned }} 分</template>
              <template v-else-if="view.myChoice === null">⏰ 時間到！未作答 0 分</template>
              <template v-else>😅 答錯了！正解是 {{ LABELS[view.correctIndex ?? 0] }}</template>
            </div>
            <div v-if="view.explanation" class="mt-0.5 text-xs font-bold text-white/90">
              {{ view.explanation }}
            </div>
          </div>
        </div>
      </template>
    </template>
  </div>
</template>
