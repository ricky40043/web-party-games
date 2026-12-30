<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import type { BingoPlayerView } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const view = computed(() => (props.state.partyBingoView as BingoPlayerView | undefined) ?? null)
const calledSet = computed(() => new Set(view.value?.calledNumbers ?? []))
const markedSet = computed(() => new Set(view.value?.marked ?? []))
const lineCellSet = computed(() => new Set(view.value?.lineCells ?? []))
const recentCalls = computed(() => (view.value?.calledNumbers ?? []).slice(-7).reverse())
const isWinner = computed(() => Boolean(view.value?.phase === 'finished' && view.value.isWinner))

const shakeIdx = ref<number | null>(null)
let shakeTimer: ReturnType<typeof setTimeout> | null = null

function clearShake() {
  if (shakeTimer !== null) {
    clearTimeout(shakeTimer)
    shakeTimer = null
  }
  shakeIdx.value = null
}

watch(
  () => view.value?.feedback?.seq,
  () => {
    const fb = view.value?.feedback
    if (fb?.kind === 'uncalled' && fb.number !== undefined && view.value) {
      const idx = view.value.card.indexOf(fb.number)
      if (idx >= 0) {
        clearShake()
        shakeIdx.value = idx
        shakeTimer = setTimeout(() => {
          shakeIdx.value = null
          shakeTimer = null
        }, 380)
      }
    }
  },
)

onBeforeUnmount(() => {
  clearShake()
})

function onTapCell(idx: number, num: number) {
  if (props.disabled || !props.sender || !view.value || view.value.phase !== 'calling') return
  if (!calledSet.value.has(num)) {
    clearShake()
    shakeIdx.value = idx
    shakeTimer = setTimeout(() => {
      shakeIdx.value = null
      shakeTimer = null
    }, 380)
  }
  props.sender.discrete('mark', { index: idx })
}

function onShuffle() {
  if (props.disabled || !props.sender || !view.value || !view.value.canShuffle) return
  props.sender.discrete('shuffle', {})
}

function cellClass(idx: number, num: number) {
  const isMarked = markedSet.value.has(idx)
  const isLine = lineCellSet.value.has(idx)
  const isCalled = calledSet.value.has(num)
  const isWish = view.value?.wishNumber === num && !isCalled
  const isShaking = shakeIdx.value === idx

  return [
    isLine
      ? 'border-amber-200 bg-gradient-to-br from-emerald-400 via-teal-400 to-amber-300 text-slate-950 shadow-lg shadow-amber-400/35'
      : isMarked
        ? 'border-emerald-300 bg-gradient-to-br from-emerald-500/90 to-cyan-500/85 text-white shadow-md shadow-emerald-500/25'
        : isCalled
          ? 'border-amber-300 bg-amber-400/25 text-amber-100 ring-2 ring-amber-300/60 animate-pulse'
          : isWish
            ? 'border-fuchsia-400/80 bg-fuchsia-500/20 text-fuchsia-100'
            : 'border-white/15 bg-white/10 text-white/90',
    isShaking ? 'bingo-shake' : '',
  ]
}
</script>

<template>
  <div class="bingo-phone flex h-full w-full flex-col gap-2 overflow-hidden bg-gradient-to-b from-[#131732] via-[#1c1638] to-[#0b1024] p-2.5 text-white select-none">
    <div v-if="!view" class="grid flex-1 place-items-center text-center">
      <div>
        <div class="text-4xl">🎱</div>
        <div class="mt-2 text-base font-black text-white/80">正在發放你的賓果卡…</div>
      </div>
    </div>

    <template v-else>
      <!-- 頂部狀態列 -->
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black">
        <span data-testid="bingo-lines" class="rounded-full bg-emerald-500/25 px-3 py-1 text-emerald-200">
          連線 {{ view.lines }} / {{ view.targetLines }}
        </span>
        <span data-testid="bingo-score" class="rounded-full bg-amber-400/25 px-3 py-1 text-amber-200">
          {{ view.score }} 分
        </span>
        <span class="rounded-full bg-white/15 px-3 py-1 text-white/90">
          <template v-if="view.phase === 'finished'">已結束</template>
          <template v-else-if="view.poolRemaining > 0">{{ view.nextCallIn }}s 開球</template>
          <template v-else>補劃 {{ view.nextCallIn }}s</template>
        </span>
      </div>

      <!-- 最新開號與近期號碼列 -->
      <div class="flex shrink-0 items-center gap-2 rounded-2xl border border-white/15 bg-white/8 px-3 py-2 backdrop-blur">
        <div
          class="grid h-12 w-12 shrink-0 place-items-center rounded-full border-2 text-xl font-black shadow-lg"
          :class="view.latestNumber !== null ? 'border-amber-200 bg-gradient-to-br from-amber-300 via-orange-400 to-rose-500 text-slate-950' : 'border-white/25 bg-white/10 text-white/60'"
          data-testid="bingo-latest"
        >
          {{ view.latestNumber ?? '?' }}
        </div>
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <div class="text-[11px] font-bold text-white/65">
            {{ view.latestNumber !== null ? `已開 ${view.calledNumbers.length} / ${view.maxNumber} 球（點亮起黃格劃記）` : '等待開出第 1 球，可先重洗卡片！' }}
          </div>
          <div class="flex items-center gap-1 overflow-hidden">
            <span
              v-for="num in recentCalls"
              :key="num"
              class="grid h-6 min-w-6 shrink-0 place-items-center rounded-full px-1.5 text-[11px] font-black"
              :class="num === view.latestNumber ? 'bg-amber-300 text-slate-950' : 'bg-white/15 text-white/85'"
            >
              {{ num }}
            </span>
          </div>
        </div>
      </div>

      <!-- N×N 賓果卡盤面 -->
      <div class="bingo-card-slot grid min-h-0 flex-1 place-items-center overflow-hidden">
        <div
          class="bingo-card-grid grid gap-1"
          :style="{ gridTemplateColumns: `repeat(${view.boardSize}, minmax(0, 1fr))` }"
        >
          <button
            v-for="(num, idx) in view.card"
            :key="idx"
            type="button"
            :data-testid="`bingo-cell-${idx}`"
            :data-number="num"
            :data-called="calledSet.has(num) ? 'true' : 'false'"
            :data-marked="markedSet.has(idx) ? 'true' : 'false'"
            :data-callable="calledSet.has(num) && !markedSet.has(idx) && view.phase === 'calling' ? 'true' : 'false'"
            :disabled="disabled || view.phase !== 'calling'"
            class="relative grid aspect-square min-h-0 min-w-0 place-items-center overflow-hidden rounded-xl border-2 font-black transition active:scale-95"
            :class="cellClass(idx, num)"
            style="touch-action: manipulation;"
            @click="onTapCell(idx, num)"
          >
            <span :class="view.boardSize === 5 ? 'bingo-cell-num' : 'bingo-cell-num-4'">{{ num }}</span>
            <span v-if="lineCellSet.has(idx)" class="absolute top-0.5 right-0.5 text-[9px] leading-none">★</span>
            <span v-else-if="markedSet.has(idx)" class="absolute top-0.5 right-0.5 text-[9px] leading-none">✓</span>
            <span v-else-if="view.wishNumber === num && !calledSet.has(num)" class="absolute top-0.5 right-0.5 text-[9px] leading-none">📣</span>
          </button>
        </div>
      </div>

      <!-- 訊息回饋列 -->
      <div
        data-testid="bingo-feedback"
        class="shrink-0 truncate rounded-xl border border-white/10 bg-black/30 px-3 py-1.5 text-center text-xs font-bold"
        :class="
          view.feedback?.kind === 'bingo'
            ? 'text-amber-200 border-amber-300/60 bg-amber-500/20'
            : view.feedback?.kind === 'line'
              ? 'text-emerald-200 border-emerald-400/50 bg-emerald-500/20'
              : view.feedback?.kind === 'uncalled'
                ? 'text-fuchsia-200'
                : 'text-white/85'
        "
      >
        <template v-if="view.phase === 'finished'">
          {{ isWinner ? (view.bingo ? '🎉 BINGO！恭喜你搶先獲勝！' : view.winnerIds.length > 1 ? `🏆 時間到，並列冠軍！（${view.score} 分）` : `🏆 時間到，你是冠軍！（${view.score} 分）`) : `🏆 本局冠軍：${view.winnerName ?? '無'}（你的成績 ${view.score} 分）` }}
        </template>
        <template v-else-if="view.feedback">{{ view.feedback.message }}</template>
        <template v-else>點亮起的黃框格劃記 +10；點未開號可許願喊號！</template>
      </div>

      <!-- 開局重洗按鈕 -->
      <button
        v-if="view.canShuffle"
        type="button"
        data-testid="bingo-shuffle"
        :disabled="disabled"
        class="shrink-0 rounded-2xl border border-cyan-300/50 bg-gradient-to-r from-cyan-500 to-indigo-500 py-2 text-sm font-black text-white shadow-lg active:scale-[0.98]"
        style="touch-action: manipulation;"
        @click="onShuffle"
      >
        🔀 重洗卡片（開號前可換）
      </button>
      <div v-else-if="view.phase === 'calling'" class="flex shrink-0 items-center justify-between px-1 text-[11px] font-bold text-white/60">
        <span>已劃 {{ view.markedCount }} / {{ view.maxNumber }} 格</span>
        <span>目前第 {{ view.rank }} 名</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.bingo-phone {
  container-type: size;
}
.bingo-card-slot {
  container-type: size;
}
.bingo-card-grid {
  width: min(100cqw, 100cqh, 360px);
  height: min(100cqw, 100cqh, 360px);
  aspect-ratio: 1 / 1;
  container-type: size;
}
.bingo-cell-num {
  font-size: clamp(10px, 10.5cqw, 22px);
  line-height: 1;
}
.bingo-cell-num-4 {
  font-size: clamp(11px, 12.5cqw, 24px);
  line-height: 1;
}
@container (max-height: 460px) {
  .bingo-phone {
    gap: 4px;
    padding: 6px 10px;
  }
}
@keyframes bingo-shake {
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-4px); }
  40% { transform: translateX(4px); }
  60% { transform: translateX(-3px); }
  80% { transform: translateX(3px); }
}
.bingo-shake {
  animation: bingo-shake 0.36s ease;
}
</style>
