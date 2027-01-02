<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { MAX_WORD_LEN, type RhythmChainPlayerView } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const draft = ref('')
const localError = ref('')
const sendingLock = ref(false)
const inputEl = ref<HTMLInputElement | null>(null)

const view = computed(() => (props.state.rhythmChainView as RhythmChainPlayerView | undefined) ?? null)

const bgClass = computed(() => {
  if (!view.value) return 'from-[#1b0e24] via-[#261124] to-[#0e0914]'
  if (view.value.phase === 'finished') return 'from-[#172554] via-[#1e1b4b] to-[#0f172a]'
  if (view.value.isMyTurn) {
    if (view.value.currentBeat === view.value.answerBeats) {
      return 'from-[#500724] via-[#881337] to-[#1f0710]'
    }
    return 'from-[#431407] via-[#7c2d12] to-[#1c0c18]'
  }
  return 'from-[#131126] via-[#1b142c] to-[#0c0a18]'
})

watch(
  () => [
    view.value?.turnSeq,
    view.value?.chainCount,
    view.value?.totalMisses,
    view.value?.topic.text,
    view.value?.activePlayerId,
    view.value?.isMyTurn,
  ],
  () => {
    sendingLock.value = false
    if (!view.value?.isMyTurn) {
      draft.value = ''
      localError.value = ''
    }
  },
)

watch(
  () => view.value?.lastError,
  (msg) => {
    if (msg) sendingLock.value = false
  },
)

/** 補次數時可能連續輪到同一人，連點兩下只算一次 */
const REPEAT_GUARD_MS = 400
let lastPassAt = -Infinity

function handlePass() {
  if (
    props.disabled
    || !props.sender
    || !view.value
    || view.value.phase !== 'playing'
    || !view.value.isMyTurn
    || view.value.inputMode !== 0
    || sendingLock.value
  ) return
  const now = Date.now()
  if (!view.value.isSolo && now - lastPassAt < REPEAT_GUARD_MS) return
  lastPassAt = now
  sendingLock.value = true
  props.sender.discrete('pass')
}

function handleSubmitText() {
  if (
    props.disabled
    || !props.sender
    || !view.value
    || view.value.phase !== 'playing'
    || !view.value.isMyTurn
    || view.value.inputMode !== 1
    || sendingLock.value
  ) return
  const cleaned = draft.value.trim()
  if (!cleaned) {
    localError.value = '請先輸入一個接龍詞！'
    inputEl.value?.focus()
    return
  }
  if (cleaned.length > MAX_WORD_LEN) {
    localError.value = `請保持在 ${MAX_WORD_LEN} 字以內！`
    return
  }
  localError.value = ''
  sendingLock.value = true
  props.sender.discrete('answer', { text: cleaned })
  draft.value = ''
  inputEl.value?.focus()
}

const errorMessage = computed(() => localError.value || view.value?.lastError || '')
const beatNumbers = computed(() => {
  const total = view.value?.answerBeats ?? 4
  return Array.from({ length: total }, (_, idx) => idx + 1)
})
</script>

<template>
  <div
    class="flex h-full w-full flex-col gap-2.5 overflow-y-auto bg-gradient-to-b p-3 text-white select-none transition-colors duration-200"
    :class="bgClass"
    style="touch-action: manipulation;"
  >
    <div v-if="!view" class="grid flex-1 place-items-center text-base font-bold text-white/75">
      正在同步節奏拍點…
    </div>

    <template v-else>
      <!-- 頂部資訊列 -->
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black">
        <span class="rounded-full bg-white/12 px-2.5 py-1">🎵 {{ view.bpm }} BPM</span>
        <span class="rounded-full bg-orange-500/28 px-2.5 py-1 text-amber-200">🔥 ×{{ view.combo }}</span>
        <span class="rounded-full bg-amber-400/22 px-2.5 py-1 text-amber-100">{{ view.myScore }} 分</span>
      </div>

      <!-- 主題卡 -->
      <div class="shrink-0 rounded-2xl border border-amber-300/35 bg-black/32 px-3.5 py-2.5 text-center backdrop-blur">
        <div class="text-[11px] font-bold tracking-widest text-amber-200/90">
          第 {{ view.topicIndex }} 題・{{ view.topic.pack }}
        </div>
        <div class="mt-0.5 text-2xl font-black text-white">
          {{ view.topic.icon }} {{ view.topic.text }}
        </div>
      </div>

      <!-- 節拍指示燈 -->
      <div v-if="view.phase === 'playing'" class="flex shrink-0 items-center justify-center gap-2 py-0.5">
        <div
          v-for="beat in beatNumbers"
          :key="beat"
          class="grid h-8 w-8 place-items-center rounded-full border text-sm font-black transition-transform duration-100"
          :class="[
            beat === view.currentBeat && beat === 1
              ? 'scale-115 border-white bg-amber-300 text-slate-950 shadow-[0_0_16px_rgba(253,224,71,0.9)]'
              : beat === view.currentBeat && beat === view.answerBeats
                ? 'scale-115 border-white bg-rose-500 text-white shadow-[0_0_16px_rgba(244,63,94,0.9)]'
                : beat === view.currentBeat
                  ? 'scale-110 border-white bg-orange-400 text-slate-950 shadow-[0_0_14px_rgba(251,146,60,0.8)]'
                  : beat < view.currentBeat
                    ? 'border-amber-300/45 bg-amber-500/30 text-amber-100'
                    : 'border-white/20 bg-white/8 text-white/45',
          ]"
        >
          {{ beat }}
        </div>
        <span class="ml-1 text-xs font-black text-amber-100">剩 {{ view.remainingBeats }} 拍</span>
      </div>

      <!-- 結算畫面 -->
      <div
        v-if="view.phase === 'finished'"
        class="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl border border-amber-300/50 bg-white/10 p-5 text-center"
      >
        <div class="text-5xl">🏆</div>
        <div class="text-2xl font-black text-amber-200">節奏接龍結束！</div>
        <div class="font-mono text-4xl font-black text-white">{{ view.myScore }} 分</div>
        <div class="text-sm font-bold text-emerald-200">
          出手 {{ view.myPasses + view.myMisses }} 次・過關 {{ view.myPasses }} 次・最佳連擊 ×{{ view.bestCombo }}・失誤 {{ view.myMisses }} 次
        </div>
      </div>

      <!-- 進行中主區 -->
      <div v-else class="flex min-h-0 flex-1 flex-col gap-3">
        <div
          data-testid="rc-turn-banner"
          :data-is-my-turn="String(view.isMyTurn)"
          class="shrink-0 rounded-2xl border-2 px-3 py-2 text-center"
          :class="view.isMyTurn
            ? 'border-amber-300/90 bg-orange-500/25 text-amber-100'
            : 'border-white/15 bg-white/8 text-white/80'"
        >
          <div v-if="view.isMyTurn" class="text-base font-black">
            🥁 {{ view.isSolo ? '單機挑戰中！跟上拍點接龍！' : '輪到你接龍！快點完成！' }}
          </div>
          <div v-else class="text-sm font-bold">
            目前輪到 <span class="font-black" :style="{ color: view.activePlayerHex }">{{ view.activePlayerEmoji }} {{ view.activePlayerName }}</span>
          </div>
        </div>

        <!-- 輪到自己 -->
        <template v-if="view.isMyTurn">
          <!-- 口頭／按鈕模式 -->
          <div v-if="view.inputMode === 0" class="flex shrink-0 flex-col justify-center">
            <button
              type="button"
              data-testid="rc-pass-btn"
              :disabled="disabled || sendingLock"
              class="flex min-h-[88px] max-h-[180px] w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-3xl border-4 border-amber-200/85 bg-gradient-to-b from-amber-300 via-orange-500 to-rose-600 px-4 py-2.5 text-slate-950 shadow-[0_10px_26px_rgba(255,138,31,0.45)] active:scale-95 disabled:opacity-55"
              @click="handlePass"
            >
              <span class="text-3xl leading-none">🥁</span>
              <span class="text-xl sm:text-2xl font-black leading-tight tracking-wide">過關下一棒</span>
              <span class="text-xs font-black leading-tight text-amber-950/85">喊出符合主題的詞後立刻按下</span>
            </button>
          </div>

          <!-- 打字送出模式 -->
          <form v-else class="flex flex-col gap-2.5" @submit.prevent="handleSubmitText">
            <input
              ref="inputEl"
              v-model="draft"
              type="text"
              data-testid="rc-text-input"
              :maxlength="MAX_WORD_LEN"
              :disabled="disabled || sendingLock"
              placeholder="輸入符合主題的接龍詞…"
              autocomplete="off"
              class="w-full rounded-2xl border-2 border-amber-300/75 bg-black/50 px-4 py-3.5 text-lg font-black text-white placeholder-white/40 outline-none focus:border-amber-200"
              @input="localError = ''"
            />
            <div
              v-if="errorMessage"
              class="rounded-xl bg-rose-500/35 px-3 py-1.5 text-center text-xs font-black text-rose-100"
            >
              ⚠️ {{ errorMessage }}
            </div>
            <button
              type="submit"
              data-testid="rc-text-submit"
              :disabled="disabled || sendingLock"
              class="w-full rounded-2xl bg-gradient-to-r from-amber-300 via-orange-500 to-rose-500 py-4 text-xl font-black text-slate-950 shadow-lg shadow-orange-500/35 active:scale-95 disabled:opacity-50"
            >
              🥁 送出接龍詞！
            </button>
          </form>
        </template>

        <!-- 等待他人 -->
        <div
          v-else
          class="flex shrink-0 flex-col items-center gap-1.5 rounded-3xl border border-white/15 bg-white/8 px-4 py-5 text-center"
        >
          <div class="text-5xl">{{ view.activePlayerEmoji }}</div>
          <div class="text-xs font-bold tracking-widest text-white/60">下一棒準備</div>
          <div class="text-xl font-black" :style="{ color: view.activePlayerHex }">{{ view.activePlayerName }}</div>
          <div class="text-xs font-bold text-white/70">{{ view.closing ? '補齊最後一圈，每人次數相同就結算！' : '先想好你的詞，輪到就馬上接！' }}</div>
        </div>

        <!-- 已接龍詞牆 / 戰績 -->
        <div class="min-h-[64px] flex-1 shrink-0 overflow-y-auto rounded-2xl border border-white/12 bg-black/28 p-2.5">
          <div class="mb-2 flex items-center justify-between text-[11px] font-black text-amber-200/90">
            <span>{{ view.inputMode === 1 ? '本題已接過（勿重複）' : '即時戰績' }}</span>
            <span>接龍 {{ view.topicChainCount }} 次・失誤 {{ view.myMisses }} 次</span>
          </div>

          <div v-if="view.inputMode === 1" class="flex flex-wrap gap-1.5">
            <span
              v-for="(word, idx) in view.recentWords"
              :key="idx"
              class="rounded-full border border-white/18 bg-white/12 px-2.5 py-1 text-xs font-bold text-white"
            >
              {{ word }}
            </span>
            <span v-if="view.recentWords.length === 0" class="text-xs font-bold text-white/45">
              還沒人接龍，搶先接第一個！
            </span>
          </div>

          <div v-else class="flex flex-col gap-1.5">
            <div
              v-for="row in view.standings"
              :key="row.id"
              class="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-bold"
              :class="row.isActive ? 'bg-orange-500/28 text-white ring-1 ring-amber-300/80' : 'bg-white/6 text-white/80'"
            >
              <span class="truncate">{{ row.rank }}. {{ row.emoji }} {{ row.name }} {{ row.isActive ? '🥁' : '' }}</span>
              <span class="shrink-0 font-mono text-amber-200">{{ row.score }}分 · ×{{ row.misses }}</span>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
