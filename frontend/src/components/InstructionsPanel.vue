<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { catalogById, difficultyLabel } from '@/catalog'
import { DEFAULT_ANSWER_SECONDS } from '@/games/047-stroop-color/logic'
import { formatSeconds, normalizeTimeScale, realSeconds } from '@/sdk/time-scale'
import { hostArtStyle, getDetailedAvailability, type ArtStyle } from '@/sdk/three/art-style'
import type { ResolvedGame, RosterPlayer } from '@/sdk/types'
import { defineAsyncComponent } from 'vue'
import type { RoundView } from '@/stores/room'
import ControllerIcon from './ControllerIcon.vue'
import GamePreview from './GamePreview.vue'
const StroopInstructionPreview = defineAsyncComponent(() => import('./StroopInstructionPreview.vue'))

const props = defineProps<{ round: RoundView; game: ResolvedGame | null; intro: boolean; practiceDefault: boolean; timeScale?: number; gameOptions?: Record<string, number>; players?: RosterPlayer[] }>()
const emit = defineEmits<{ begin: [practice: boolean]; skip: []; 'update:timeScale': [scale: number]; 'update:gameOptions': [options: Record<string, number>] }>()
const meta = computed(() => catalogById[props.round.gameId])
const isStroop = computed(() => props.round.gameId === '047-stroop-color')
const scale = computed(() => normalizeTimeScale(props.timeScale))
const artStyleVersion = ref(0)
const unsubArtStyle = hostArtStyle.subscribe(() => { artStyleVersion.value++ })
const detailedAvailability = computed(() => getDetailedAvailability(props.round.gameId))
const selectedArtStyle = computed<ArtStyle>(() => {
  void artStyleVersion.value
  return hostArtStyle.resolvePreference(props.round.gameId)
})
const pickArtStyle = (style: ArtStyle) => {
  hostArtStyle.setGameOverride(props.round.gameId, style)
}
const duration = computed(() => realSeconds(meta.value?.duration ?? 0, scale.value))
const durationLabel = computed(() => formatSeconds(duration.value))
const selectedSeconds = computed(() => props.gameOptions?.answerSeconds ?? DEFAULT_ANSWER_SECONDS)
function setScale(e: Event) { emit('update:timeScale', normalizeTimeScale(Number((e.target as HTMLInputElement).value))) }
// 玩法說明動畫：步驟逐條出現
const shown = ref(0)
let t: ReturnType<typeof setInterval> | undefined
onBeforeUnmount(() => { clearInterval(t); unsubArtStyle() })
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
  <div class="absolute inset-0 flex items-center justify-center bg-[#1b1340]/90 p-[2.5%]" data-testid="instructions">
    <!-- Content scrolls inside the top area; the action bar is pinned so every button is always on screen. -->
    <div class="card flex max-h-[94%] w-full max-w-[96%] flex-col !p-[1.8%]" data-testid="instructions-panel">
      <div class="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-[3%]">
        <div class="min-h-0 overflow-y-auto pr-1">
          <div class="flex items-center gap-2 text-lg font-bold text-party-300">第 {{ round.index + 1 }} / {{ round.total }} 款 <span v-if="meta?.implementationStatus === 'in-progress'" data-testid="beta-round-badge" class="rounded-lg bg-amber-400/20 px-2 py-1 text-sm text-amber-200">測試版</span></div>
          <h1 class="mt-1 flex items-center gap-3 font-black" :class="isStroop ? 'text-3xl' : 'text-4xl'">
            <span>{{ game?.thumbnail }}</span><span data-testid="game-title">{{ meta?.name }}</span>
          </h1>
          <p class="mt-2 text-white/80" :class="isStroop ? 'text-base' : 'text-xl'">{{ meta?.mechanic }}</p>
          <ol class="mt-3 space-y-2 font-bold" :class="isStroop ? 'text-base' : 'text-xl'">
            <li v-for="(s, i) in game?.instructions ?? []" :key="i" class="flex gap-3 transition-all duration-500" :class="i < shown ? 'opacity-100' : 'translate-y-2 opacity-0'">
              <span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-party-400 text-base text-black">{{ i + 1 }}</span>
              <span>{{ s }}</span>
            </li>
          </ol>
          <div class="mt-3 flex flex-wrap items-center gap-4 text-base text-white/70">
            <span>難度：{{ meta ? difficultyLabel[meta.difficulty] : '' }}</span>
            <span v-if="round.practiceRun">已試玩 {{ round.practiceRun }} 次</span>
            <div class="flex items-center gap-1.5 rounded-xl bg-black/30 px-2.5 py-1 text-sm" data-testid="instructions-art-style">
              <span class="text-white/70">🎨 美術風格：</span>
              <button
                type="button"
                data-testid="instructions-art-classic"
                class="rounded-lg px-2.5 py-0.5 font-bold transition"
                :class="selectedArtStyle === 'classic' ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/80 hover:bg-white/20'"
                @click="pickArtStyle('classic')"
              >
                Q 版
              </button>
              <button
                type="button"
                data-testid="instructions-art-detailed"
                class="rounded-lg px-2.5 py-0.5 font-bold transition"
                :class="selectedArtStyle === 'detailed' ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-white/80 hover:bg-white/20'"
                @click="pickArtStyle('detailed')"
              >
                精細版
              </button>
              <span
                v-if="detailedAvailability === 'wip'"
                class="rounded bg-white/10 px-1.5 py-0.5 text-xs text-white/60"
              >
                精細版未完成
              </span>
            </div>
          </div>
          <div v-if="$slots.practice" class="mt-3 rounded-2xl bg-black/30 p-3" data-testid="practice-result-inline"><slot name="practice" /></div>
          <p v-if="round.abortReason === 'host_reload'" class="mt-3 rounded-xl bg-amber-400/20 px-4 py-2 text-lg">主畫面重新整理過，這一款從頭開始（剛才那回合不計分）</p>
        </div>
        <div class="flex min-h-0 flex-col items-center justify-center gap-2">
          <template v-if="isStroop">
            <GamePreview v-if="intro" :id="round.gameId" class="!w-[26vw] max-w-[28rem]" />
            <StroopInstructionPreview :players="players ?? []" :answer-seconds="selectedSeconds" class="!w-[34vw] max-w-[36rem]" />
          </template>
          <GamePreview v-else-if="intro" :id="round.gameId" class="!w-[38vw] max-w-[50rem]" />
          <ControllerIcon v-else-if="meta" :type="meta.controllerType" />
        </div>
      </div>

      <div class="mt-[1.4%] flex shrink-0 items-center gap-4 border-t-2 border-white/10 pt-[1.4%]" data-testid="instructions-actions">
        <div class="min-w-0 flex-1 rounded-xl bg-black/25 px-3 py-2">
          <div class="flex items-center gap-3">
            <label for="game-time-scale" class="shrink-0 text-sm font-bold">⏱ 時間倍率</label>
            <div class="relative min-w-0 flex-1">
              <input id="game-time-scale" data-testid="game-time-scale" type="range" min="0.5" max="2" step="0.05" :value="scale" class="w-full accent-amber-400" @input="setScale" />
              <div class="relative h-4 text-[11px] text-white/60"><span class="absolute left-0">0.5×</span><span class="absolute left-1/3 -translate-x-1/2">1×</span><span class="absolute right-0">2×</span></div>
            </div>
            <span data-testid="selected-time-scale" class="shrink-0 font-black text-party-300">×{{ scale }}</span>
            <span class="shrink-0 text-sm text-white/70">{{ meta?.duration }} 秒 →</span>
            <span data-testid="scaled-duration" class="shrink-0 font-black text-party-300">{{ durationLabel }} 秒</span>
            <button type="button" data-testid="reset-time-scale" class="shrink-0 rounded-lg bg-white/15 px-2 py-1 text-xs" @click="emit('update:timeScale', 1)">恢復預設</button>
          </div>
          <div v-if="meta?.options?.length" class="flex flex-wrap gap-x-4 gap-y-2">
            <label v-for="option in meta.options" :key="option.key" class="flex items-center gap-2 text-sm">
              {{ option.label }}
              <select
                :value="gameOptions?.[option.key] ?? option.default"
                class="rounded bg-slate-800 px-2 py-1"
                @change="emit('update:gameOptions', { ...gameOptions, [option.key]: Number(($event.target as HTMLSelectElement).value) })"
              >
                <option v-for="value in option.values" :key="value" :value="value">{{ value }}</option>
              </select>
            </label>
          </div>
          <div v-if="isStroop" class="text-xs text-white/80">每題實際作答時間 {{ formatSeconds(realSeconds(selectedSeconds, scale)) }} 秒</div>
        </div>
        <button data-testid="begin-practice" class="btn shrink-0 px-6 py-3 text-xl" :class="practiceDefault && !round.practiceRun ? 'bg-party-400 text-black' : 'bg-white/15'" @click="emit('begin', true)">
          🧪 試玩一次
        </button>
        <button data-testid="begin-round" class="btn shrink-0 px-6 py-3 text-xl" :class="practiceDefault && !round.practiceRun ? 'bg-white/15' : 'bg-party-400 text-black'" @click="emit('begin', false)">
          ▶ 正式開始
        </button>
        <button class="btn-ghost shrink-0 px-4 py-3 text-sm" data-testid="skip-game" @click="emit('skip')">跳過這款</button>
      </div>
    </div>
  </div>
</template>
