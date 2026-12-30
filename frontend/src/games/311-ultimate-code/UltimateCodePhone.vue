<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import type { UltimateCodePlayerView } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const draft = ref('')
const localError = ref('')

const view = computed(() => (props.state.ultimateCodeView as UltimateCodePlayerView | undefined) ?? null)

const maxDigits = computed(() => {
  const high = view.value ? Math.max(10, view.value.max - 1) : 100
  return String(high).length
})

const draftNum = computed<number | null>(() => {
  if (!draft.value) return null
  const n = Number(draft.value)
  return Number.isInteger(n) ? n : null
})

const isDraftValid = computed(() => {
  if (!view.value || view.value.phase !== 'guessing' || !view.value.isMyTurn) return false
  if (draftNum.value === null) return false
  return draftNum.value > view.value.min && draftNum.value < view.value.max
})

const validationHint = computed(() => {
  if (!view.value) return ''
  if (localError.value) return localError.value
  if (view.value.lastError) return view.value.lastError
  if (draftNum.value === null) {
    return view.value.onlyOneLeft
      ? `只剩最後一個數字 ${view.value.min + 1}`
      : `請輸入 ${view.value.min + 1} ～ ${view.value.max - 1}`
  }
  if (draftNum.value <= view.value.min) return `⚠️ 必須大於 ${view.value.min}`
  if (draftNum.value >= view.value.max) return `⚠️ 必須小於 ${view.value.max}`
  return `✅ 合法數字！按下送出挑戰`
})

const tensionTone = computed(() => {
  const t = view.value?.tension ?? 0
  if (t >= 0.75) return 'border-rose-400/70 bg-rose-500/20 text-rose-100'
  if (t >= 0.45) return 'border-orange-400/60 bg-orange-500/18 text-orange-100'
  return 'border-amber-300/45 bg-amber-400/12 text-amber-100'
})

// 換局、換人或區間變更時自動清空輸入與本地錯誤（改用原始字串 key，避免每秒倒數新物件參考誤清草稿）
watch(
  () => {
    const v = view.value
    return v ? `${v.round}|${v.currentPlayerId}|${v.min}|${v.max}|${v.isMyTurn}` : ''
  },
  () => {
    draft.value = ''
    localError.value = ''
  },
)

function appendDigit(d: string) {
  if (props.disabled || !view.value?.isMyTurn) return
  localError.value = ''
  if (draft.value === '0') {
    draft.value = d
    return
  }
  if (draft.value.length >= maxDigits.value) return
  draft.value += d
}

function clearDraft() {
  if (props.disabled || !view.value?.isMyTurn) return
  draft.value = ''
  localError.value = ''
}

function backspace() {
  if (props.disabled || !view.value?.isMyTurn) return
  draft.value = draft.value.slice(0, -1)
  localError.value = ''
}

/** 僅從公開合法開區間 [min+1, max-1] 隨機挑數填入（絕不存取秘密炸彈） */
function fillRandomSafe() {
  if (props.disabled || !view.value || view.value.phase !== 'guessing' || !view.value.isMyTurn) return
  const low = view.value.min + 1
  const high = view.value.max - 1
  if (high < low) return
  const pick = low + Math.floor(Math.random() * (high - low + 1))
  draft.value = String(pick)
  localError.value = ''
}

function submitGuess() {
  if (props.disabled || !props.sender || !view.value || view.value.phase !== 'guessing' || !view.value.isMyTurn) return
  if (draftNum.value === null) {
    localError.value = '請先輸入數字'
    return
  }
  if (draftNum.value <= view.value.min || draftNum.value >= view.value.max) {
    localError.value = `請輸入 ${view.value.min + 1} ～ ${view.value.max - 1} 之間的整數`
    return
  }
  const value = draftNum.value
  localError.value = ''
  draft.value = ''
  props.sender.discrete('guess', { value })
}

const keypadRows = [
  ['7', '8', '9'],
  ['4', '5', '6'],
  ['1', '2', '3'],
]
</script>

<template>
  <div
    class="flex h-full w-full flex-col gap-2.5 overflow-hidden bg-gradient-to-b from-[#1a1026] via-[#221126] to-[#0f1020] p-3 text-white select-none"
    style="touch-action: manipulation;"
  >
    <div v-if="!view" class="grid flex-1 place-items-center text-base font-bold text-white/70">
      正在同步炸彈區間…
    </div>

    <template v-else>
      <!-- 頂部狀態列 -->
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black">
        <span class="rounded-full bg-white/12 px-2.5 py-1">第 {{ view.round }}/{{ view.totalRounds }} 局</span>
        <span class="rounded-full bg-amber-400/20 px-2.5 py-1 text-amber-200">
          {{ view.myScore }} 分 · 💥×{{ view.myHits }}
        </span>
        <span
          v-if="view.phase === 'guessing'"
          class="rounded-full px-2.5 py-1 font-mono"
          :class="view.remainingSec <= 5 ? 'animate-pulse bg-rose-500/40 text-rose-100' : 'bg-white/12 text-white'"
        >
          {{ view.remainingSec }}s
        </span>
      </div>

      <!-- 當前安全區間 -->
      <div class="shrink-0 rounded-2xl border px-3 py-2 text-center" :class="tensionTone">
        <div class="text-[11px] font-bold tracking-widest opacity-80">目前安全區間（不含上下限）</div>
        <div class="mt-0.5 flex items-baseline justify-center gap-3 font-mono text-3xl font-black tracking-tight">
          <span class="text-sky-200">{{ view.min }}</span>
          <span class="text-xl opacity-80">~</span>
          <span class="text-amber-200">{{ view.max }}</span>
        </div>
        <div v-if="view.lastGuess" class="mt-0.5 text-[11px] font-bold text-white/75">
          上一手：{{ view.lastGuess.playerName }} 猜 <span class="font-mono text-white">{{ view.lastGuess.guess }}</span>
          <span v-if="view.lastGuess.direction === 'higher'" class="ml-1 text-sky-300">太小 ↑</span>
          <span v-else-if="view.lastGuess.direction === 'lower'" class="ml-1 text-amber-300">太大 ↓</span>
          <span v-else class="ml-1 text-rose-300">引爆 💥</span>
        </div>
      </div>

      <!-- 引爆揭曉 -->
      <div
        v-if="view.phase === 'boom' && view.boom"
        class="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl border-2 border-rose-400 bg-rose-950/60 p-4 text-center"
      >
        <div class="text-5xl">💥</div>
        <div class="text-sm font-black tracking-widest text-amber-200">BOOM! 炸彈數字</div>
        <div class="font-mono text-6xl font-black text-amber-300">{{ view.boom.bomb }}</div>
        <div
          class="rounded-full px-4 py-1.5 text-base font-black"
          :class="view.boom.survived ? 'bg-emerald-500/25 text-emerald-200' : 'bg-rose-500/35 text-rose-100'"
        >
          {{ view.boom.survived ? '✅ 驚險逃過！+100 分' : '😭 你踩中炸彈！+0 分' }}
        </div>
        <div class="text-xs font-bold text-white/70">踩雷者：{{ view.boom.playerName }}</div>
      </div>

      <!-- 遊戲結束 -->
      <div
        v-else-if="view.phase === 'finished'"
        class="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl border border-amber-300/45 bg-white/8 p-4 text-center"
      >
        <div class="text-4xl">🏆</div>
        <div class="text-xl font-black text-amber-200">本場結算完成</div>
        <div class="font-mono text-4xl font-black text-white">{{ view.myScore }} 分</div>
        <div class="text-sm font-bold text-rose-200">總中彈：{{ view.myHits }} 次</div>
      </div>

      <!-- 輪到我：數字鍵盤 -->
      <div
        v-else-if="view.isMyTurn"
        data-testid="uc-turn-banner"
        data-my-turn="true"
        class="flex min-h-0 flex-1 flex-col gap-2"
      >
        <div class="shrink-0 rounded-2xl border-2 border-amber-300/65 bg-black/40 px-3 py-2 text-center">
          <div class="text-[11px] font-black tracking-wider text-amber-300">💣 輪到你出手！</div>
          <div
            data-testid="uc-display"
            class="font-mono text-4xl font-black tracking-widest leading-tight min-h-[2.6rem]"
            :class="draft ? 'text-white' : 'text-white/25'"
          >
            {{ draft || '?' }}
          </div>
          <div
            class="text-[11px] font-bold"
            :class="isDraftValid ? 'text-emerald-300' : (localError || view.lastError || (draftNum !== null && !isDraftValid)) ? 'text-rose-300' : 'text-white/65'"
          >
            {{ validationHint }}
          </div>
        </div>

        <!-- 3×4 數字鍵盤 -->
        <div class="grid min-h-0 flex-1 grid-cols-3 gap-1.5">
          <template v-for="(row, rIdx) in keypadRows" :key="rIdx">
            <button
              v-for="digit in row"
              :key="digit"
              type="button"
              :data-testid="`uc-key-${digit}`"
              :disabled="disabled"
              class="rounded-2xl border border-white/15 bg-white/12 text-2xl font-black text-white active:scale-95 active:bg-white/25 disabled:opacity-40"
              @click="appendDigit(digit)"
            >
              {{ digit }}
            </button>
          </template>
          <button
            type="button"
            data-testid="uc-clear"
            :disabled="disabled"
            class="rounded-2xl border border-white/15 bg-white/8 text-base font-black text-rose-200 active:scale-95 active:bg-rose-500/25 disabled:opacity-40"
            @click="clearDraft"
          >
            清空
          </button>
          <button
            type="button"
            data-testid="uc-key-0"
            :disabled="disabled"
            class="rounded-2xl border border-white/15 bg-white/12 text-2xl font-black text-white active:scale-95 active:bg-white/25 disabled:opacity-40"
            @click="appendDigit('0')"
          >
            0
          </button>
          <button
            type="button"
            data-testid="uc-backspace"
            :disabled="disabled"
            class="rounded-2xl border border-white/15 bg-white/8 text-xl font-black text-amber-200 active:scale-95 active:bg-white/20 disabled:opacity-40"
            @click="backspace"
          >
            ⌫
          </button>
        </div>

        <!-- 快捷操作列 -->
        <div class="grid shrink-0 grid-cols-5 gap-2">
          <button
            type="button"
            data-testid="uc-random-safe"
            :disabled="disabled"
            class="col-span-2 rounded-2xl border border-sky-300/45 bg-sky-500/25 py-3 text-sm font-black text-sky-100 active:scale-95 disabled:opacity-40"
            @click="fillRandomSafe"
          >
            🎲 隨機填數
          </button>
          <button
            type="button"
            data-testid="uc-submit"
            :disabled="disabled || !isDraftValid"
            class="col-span-3 rounded-2xl py-3 text-lg font-black transition active:scale-95 disabled:opacity-40"
            :class="isDraftValid ? 'bg-gradient-to-r from-orange-400 to-rose-500 text-slate-950 shadow-lg shadow-orange-500/30' : 'bg-white/15 text-white/60'"
            @click="submitGuess"
          >
            送出數字！
          </button>
        </div>
      </div>

      <!-- 非我回合：等待畫面 + 簡易排行 -->
      <div
        v-else
        data-testid="uc-turn-banner"
        data-my-turn="false"
        class="flex min-h-0 flex-1 flex-col gap-2.5"
      >
        <div class="flex shrink-0 flex-col items-center gap-1 rounded-3xl border border-white/15 bg-white/8 px-4 py-5 text-center">
          <div class="text-4xl">{{ view.currentPlayerEmoji }}</div>
          <div class="text-xs font-bold tracking-widest text-white/60">目前出手玩家</div>
          <div class="text-2xl font-black" :style="{ color: view.currentPlayerHex }">{{ view.currentPlayerName }}</div>
          <div class="text-xs font-bold text-white/65">輪到你時數字鍵盤將自動解鎖</div>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-white/12 bg-white/6 p-2.5">
          <div class="mb-1.5 text-[11px] font-black tracking-wider text-amber-200/85">即時戰況</div>
          <div class="flex flex-col gap-1.5">
            <div
              v-for="row in view.standings"
              :key="row.id"
              class="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-bold"
              :class="row.isCurrent ? 'bg-orange-400/20 text-white ring-1 ring-orange-300/60' : 'bg-black/25 text-white/80'"
            >
              <span class="truncate">{{ row.rank }}. {{ row.emoji }} {{ row.name }}</span>
              <span class="shrink-0 font-mono text-amber-200">{{ row.score }}分 · 💥{{ row.hits }}</span>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
