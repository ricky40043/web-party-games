<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { catalogById, difficultyLabel } from '@/catalog'
import { DEFAULT_ANSWER_SECONDS } from '@/games/047-stroop-color/logic'
import { formatSeconds, normalizeTimeScale, realSeconds } from '@/sdk/time-scale'
import type { ResolvedGame, RosterPlayer } from '@/sdk/types'
import { defineAsyncComponent } from 'vue'
import type { RoundView } from '@/stores/room'
import ControllerIcon from './ControllerIcon.vue'
import GamePreview from './GamePreview.vue'
const StroopInstructionPreview = defineAsyncComponent(() => import('./StroopInstructionPreview.vue'))

const props = defineProps<{ round: RoundView; game: ResolvedGame | null; intro: boolean; practiceDefault: boolean; timeScale?: number; players?: RosterPlayer[] }>()
const emit = defineEmits<{ begin: [practice: boolean]; skip: []; 'update:timeScale': [scale: number] }>()
const meta = computed(() => catalogById[props.round.gameId])
const isStroop = computed(() => props.round.gameId === '047-stroop-color')
const scale = computed(() => normalizeTimeScale(props.timeScale))
const duration = computed(() => realSeconds(meta.value?.duration ?? 0, scale.value))
const durationLabel = computed(() => formatSeconds(duration.value))
const selectedSeconds = DEFAULT_ANSWER_SECONDS
function setScale(e: Event) { emit('update:timeScale', normalizeTimeScale(Number((e.target as HTMLInputElement).value))) }
// 玩法說明動畫：步驟逐條出現
const shown = ref(0)
let t: ReturnType<typeof setInterval> | undefined
onBeforeUnmount(() => clearInterval(t))
watch(
  () => [props.round.gameId, props.game] as const,
  () => {
    clearInterval(t)
    shown.value = props.intro ? 0 : 99
    if (!props.intro) return
    const steps = props.game?.instructions.length ?? 0
    let i = 0
    t = setInterval(() => {
      shown.value = ++i
      if (i >= steps) clearInterval(t)
    }, 900)
  },
  { immediate: true },
)
</script>

<template>
  <div class="absolute inset-0 flex items-center justify-center bg-[#1b1340]/90 p-[3%]" data-testid="instructions">
    <div class="grid max-h-[96%] w-full grid-cols-[minmax(0,1fr)_auto] overflow-y-auto rounded-[2rem] bg-white/10 shadow-2xl" :class="isStroop ? 'max-w-[96%] gap-[2%] p-[2%]' : 'max-w-[94%] gap-[3%] p-[2%]'">
      <div>
        <div class="flex items-center gap-2 text-xl font-bold text-party-300">第 {{ round.index + 1 }} / {{ round.total }} 款 <span v-if="meta?.implementationStatus === 'in-progress'" data-testid="beta-round-badge" class="rounded-lg bg-amber-400/20 px-2 py-1 text-sm text-amber-200">測試版</span></div>
        <h1 class="mt-1 flex items-center gap-4 font-black" :class="isStroop ? 'text-4xl' : 'text-5xl'">
          <span>{{ game?.thumbnail }}</span><span data-testid="game-title">{{ meta?.name }}</span>
        </h1>
        <p class="mt-3 text-white/80" :class="isStroop ? 'text-lg' : 'text-2xl'">{{ meta?.mechanic }}</p>
        <ol class="mt-4 space-y-2 font-bold" :class="isStroop ? 'text-lg' : 'text-2xl'">
          <li v-for="(s, i) in game?.instructions ?? []" :key="i" class="flex gap-3 transition-all duration-500" :class="i < shown ? 'opacity-100' : 'translate-y-2 opacity-0'">
            <span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-party-400 text-black">{{ i + 1 }}</span>
            <span>{{ s }}</span>
          </li>
        </ol>
        <div class="mt-4 rounded-2xl bg-black/25 px-4 py-3">
          <div class="flex items-center justify-between gap-3">
            <label for="game-time-scale" class="font-bold text-lg">⏱ 遊戲時間倍率</label>
            <div class="flex items-center gap-2">
              <span data-testid="selected-time-scale" class="font-black text-party-300">×{{ scale }}</span>
              <button type="button" data-testid="reset-time-scale" class="rounded-lg bg-white/15 px-3 py-1 text-sm" @click="emit('update:timeScale', 1)">恢復預設</button>
            </div>
          </div>
          <input id="game-time-scale" data-testid="game-time-scale" type="range" min="0.5" max="2" step="0.05" :value="scale" class="mt-2 w-full accent-amber-400" @input="setScale" />
          <div class="relative h-5 text-sm text-white/70"><span class="absolute left-0">0.5×</span><span class="absolute left-1/3 -translate-x-1/2">1× 預設</span><span class="absolute right-0">2×</span></div>
          <div class="mt-2 flex flex-wrap items-center justify-between gap-1 text-lg">
            <span>預設 {{ meta?.duration }} 秒</span>
            <span data-testid="scaled-duration" class="font-black text-party-300">{{ durationLabel }} 秒</span>
          </div>
          <div v-if="isStroop" class="text-sm text-white/80">每題：預設 5 秒 → {{ formatSeconds(realSeconds(5, scale)) }} 秒</div>
          <p class="mt-1 text-xs text-white/70">整局、題目及記憶階段依同一倍率調整；規則中的秒數為 1× 基準。遊戲節奏會一併調整。</p>
        </div>
        <div class="mt-3 flex gap-4 text-lg text-white/70">
          <span>難度：{{ meta ? difficultyLabel[meta.difficulty] : '' }}</span>
          <span v-if="round.practiceRun">已試玩 {{ round.practiceRun }} 次</span>
        </div>
        <p v-if="round.abortReason === 'host_reload'" class="mt-3 rounded-xl bg-amber-400/20 px-4 py-2 text-lg">主畫面重新整理過，這一款從頭開始（剛才那回合不計分）</p>
      </div>
      <div class="flex flex-col items-center justify-between" :class="isStroop ? 'gap-3' : 'gap-6'">
        <div v-if="isStroop" class="flex flex-col items-center gap-2">
          <GamePreview v-if="intro" :id="round.gameId" class="!w-[30vw] max-w-[30rem]" />
          <StroopInstructionPreview :players="players ?? []" :answer-seconds="selectedSeconds" class="!w-[40vw] max-w-[40rem]" />
        </div>
        <GamePreview v-else-if="intro" :id="round.gameId" class="!w-[36vw] max-w-[48rem]" />
        <ControllerIcon v-else-if="meta" :type="meta.controllerType" />
        <div class="flex gap-3" :class="isStroop ? 'w-full flex-wrap justify-center' : 'w-64 flex-col'">
          <button data-testid="begin-practice" class="btn" :class="[isStroop ? 'px-4 py-2 text-lg' : 'py-4 text-2xl', practiceDefault && !round.practiceRun ? 'bg-party-400 text-black' : 'bg-white/15']" @click="emit('begin', true)">
            🧪 試玩一次
          </button>
          <button data-testid="begin-round" class="btn" :class="[isStroop ? 'px-4 py-2 text-lg' : 'py-4 text-2xl', practiceDefault && !round.practiceRun ? 'bg-white/15' : 'bg-party-400 text-black']" @click="emit('begin', false)">
            ▶ 正式開始
          </button>
          <button class="btn-ghost py-2 text-base" data-testid="skip-game" @click="emit('skip')">跳過這款</button>
        </div>
      </div>
    </div>
  </div>
</template>
