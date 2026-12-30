<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { MAX_WORD_LEN, themeLabel, type WordChainPlayerView } from './logic'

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

const view = computed(() => (props.state.wordChainView as WordChainPlayerView | undefined) ?? null)

const isUrgent = computed(() => Boolean(view.value && view.value.phase === 'playing' && (view.value.timerExpired || Math.ceil(view.value.remainingSec) <= 3)))
const timerPct = computed(() => {
  if (!view.value || view.value.turnSeconds <= 0) return 0
  return Math.max(0, Math.min(100, (view.value.remainingSec / view.value.turnSeconds) * 100))
})

const bgClass = computed(() => {
  if (!view.value) return 'from-[#160b28] via-[#1c1033] to-[#0b0a18]'
  if (view.value.theme === 1) {
    return view.value.isMyTurn
      ? 'from-[#14532d] via-[#0f3b22] to-[#3f0d18]'
      : 'from-[#0b2918] via-[#0f2419] to-[#1a0d14]'
  }
  return view.value.isMyTurn
    ? 'from-[#3b0b3f] via-[#2b1048] to-[#0f172a]'
    : 'from-[#120d26] via-[#171530] to-[#0a0c1c]'
})

// 換回合、換主題或換輪時自動解除送出鎖定
watch(
  () => [view.value?.round, view.value?.category.id, view.value?.currentPlayerId, view.value?.totalWordCount, view.value?.isMyTurn],
  () => {
    sendingLock.value = false
    if (!view.value?.isMyTurn) {
      draft.value = ''
      localError.value = ''
    }
  },
)

// 收到重複詞彙或驗證錯誤時立即解鎖讓玩家重打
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
  if (props.disabled || !props.sender || !view.value || !view.value.isMyTurn || view.value.inputMode !== 0 || sendingLock.value) return
  const now = Date.now()
  if (!view.value.isSoloHost && now - lastPassAt < REPEAT_GUARD_MS) return
  lastPassAt = now
  sendingLock.value = true
  props.sender.discrete('pass')
}

function handleSubmitWord() {
  if (props.disabled || !props.sender || !view.value || !view.value.isMyTurn || view.value.inputMode !== 1 || sendingLock.value) return
  const cleaned = draft.value.trim()
  if (!cleaned) {
    localError.value = '請先輸入一個詞語！'
    inputEl.value?.focus()
    return
  }
  if ([...cleaned].length > MAX_WORD_LEN) {
    localError.value = `請保持在 ${MAX_WORD_LEN} 字以內！`
    return
  }
  localError.value = ''
  sendingLock.value = true
  props.sender.discrete('word', { text: cleaned })
  draft.value = ''
  inputEl.value?.focus()
}

const errorMessage = computed(() => localError.value || view.value?.lastError || '')
</script>

<template>
  <div
    class="flex h-full w-full flex-col gap-3 overflow-hidden bg-gradient-to-b p-3.5 text-white select-none transition-colors duration-300"
    :class="bgClass"
    style="touch-action: manipulation;"
  >
    <div v-if="!view" class="grid flex-1 place-items-center text-base font-bold text-white/75">
      正在同步詞語接龍狀態…
    </div>

    <template v-else>
      <!-- 頂部狀態列 -->
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black">
        <span class="rounded-full bg-white/12 px-2.5 py-1">{{ view.closing ? '補齊最後一圈' : `第 ${view.round}/${view.totalRounds} 輪` }}</span>
        <span class="rounded-full bg-orange-500/25 px-2.5 py-1 text-amber-200 border border-orange-300/40">🔥 連勝 {{ view.streak }}</span>
        <span class="rounded-full bg-amber-400/20 px-2.5 py-1 text-amber-200">{{ view.myScore }} 分</span>
      </div>

      <!-- 主題分類卡 -->
      <div class="shrink-0 rounded-2xl border border-white/20 bg-black/32 px-3.5 py-3 text-center backdrop-blur">
        <div class="text-[11px] font-bold tracking-widest text-amber-200/90">
          {{ view.category.icon }} {{ view.category.group }}・{{ themeLabel(view.theme) }}
        </div>
        <div class="mt-1 text-2xl font-black leading-snug text-white">
          {{ view.category.title }}
        </div>
        <div class="mt-0.5 text-[11px] font-bold text-white/70">
          {{ view.category.hint }}
        </div>
      </div>

      <!-- 倒數進度條 -->
      <div v-if="view.phase === 'playing'" class="shrink-0 rounded-xl bg-black/30 px-3 py-2">
        <div class="mb-1 flex items-center justify-between text-xs font-black">
          <span :class="isUrgent ? 'text-rose-300 animate-pulse' : 'text-white/80'">
            {{ view.timerExpired ? '⏰ 時間到！等主持人裁決' : isUrgent ? '🔥 最後衝刺！' : '剩餘時間' }}
          </span>
          <span class="font-mono text-base" :class="isUrgent ? 'text-rose-300' : 'text-amber-200'">
            {{ Math.max(0, Math.ceil(view.remainingSec)) }} 秒
          </span>
        </div>
        <div class="h-2.5 w-full overflow-hidden rounded-full bg-white/15">
          <div
            class="h-full rounded-full transition-all duration-150"
            :class="isUrgent ? 'bg-rose-500' : view.theme === 1 ? 'bg-emerald-400' : 'bg-pink-400'"
            :style="{ width: `${timerPct}%` }"
          />
        </div>
      </div>

      <!-- 結束結算 -->
      <div
        v-if="view.phase === 'finished'"
        class="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl border border-amber-300/50 bg-white/10 p-5 text-center"
      >
        <div class="text-5xl">🏆</div>
        <div class="text-2xl font-black text-amber-200">本局接龍完成！</div>
        <div class="font-mono text-4xl font-black text-white">{{ view.myScore }} 分</div>
        <div class="text-sm font-bold text-emerald-200">出棒 {{ view.myPasses + view.myMisses }} 次・接詞 {{ view.myPasses }} 次・失誤 {{ view.myMisses }} 次</div>
      </div>

      <!-- 進行中主控區 -->
      <template v-else>
        <div
          data-testid="wc-turn-banner"
          :data-is-my-turn="String(view.isMyTurn)"
          class="shrink-0 rounded-2xl border-2 px-3 py-2.5 text-center"
          :class="view.isMyTurn ? 'border-emerald-300/80 bg-emerald-500/20' : 'border-white/15 bg-white/8'"
        >
          <div v-if="view.isMyTurn" class="text-base font-black text-emerald-200">
            ⚡ 輪到你了！{{ view.inputMode === 0 ? '快喊出詞語並交棒！' : '快輸入不重複詞語！' }}
          </div>
          <div v-else class="text-sm font-black text-white/85">
            目前輪到：<span :style="{ color: view.currentPlayerHex }">{{ view.currentPlayerEmoji }} {{ view.currentPlayerName }}</span>
          </div>
        </div>

        <!-- 輪到我 -->
        <template v-if="view.isMyTurn">
          <!-- 模式 0：現場口頭交棒 -->
          <div v-if="view.inputMode === 0" class="flex min-h-0 flex-1 flex-col justify-center">
            <button
              type="button"
              data-testid="wc-pass-btn"
              :disabled="disabled || sendingLock"
              class="flex h-full max-h-[240px] w-full flex-col items-center justify-center gap-2 rounded-3xl border-4 border-emerald-200/80 bg-gradient-to-b from-emerald-400 via-emerald-500 to-teal-700 text-slate-950 shadow-[0_14px_34px_rgba(16,185,129,0.45)] active:scale-95 disabled:opacity-55"
              @click="handlePass"
            >
              <span class="text-6xl leading-none">✅</span>
              <span class="text-3xl font-black tracking-wide">接詞成功・下一位</span>
              <span class="text-xs font-extrabold text-emerald-950/85">大聲說出不重複詞彙後按下</span>
            </button>
          </div>

          <!-- 模式 1：手機打字防重複接詞 -->
          <form v-else class="flex flex-col gap-2.5" @submit.prevent="handleSubmitWord">
            <input
              ref="inputEl"
              v-model="draft"
              type="text"
              data-testid="wc-text-input"
              :maxlength="MAX_WORD_LEN"
              :disabled="disabled || sendingLock"
              placeholder="輸入符合主題的詞語…"
              autocomplete="off"
              class="w-full rounded-2xl border-2 border-pink-300/75 bg-black/50 px-4 py-3.5 text-lg font-black text-white placeholder-white/40 outline-none focus:border-amber-200"
              @input="localError = ''"
            />
            <div v-if="errorMessage" class="rounded-xl bg-rose-500/35 px-3 py-1.5 text-center text-xs font-black text-rose-100">
              ⚠️ {{ errorMessage }}
            </div>
            <button
              type="submit"
              data-testid="wc-text-submit"
              :disabled="disabled || sendingLock"
              class="w-full rounded-2xl bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 py-4 text-xl font-black text-slate-950 shadow-lg shadow-emerald-500/35 active:scale-95 disabled:opacity-50"
            >
              🚀 送出詞語接龍！
            </button>
          </form>
        </template>

        <!-- 等待他人 -->
        <div
          v-else
          class="flex shrink-0 flex-col items-center gap-1 rounded-2xl border border-white/15 bg-white/6 px-4 py-4 text-center"
        >
          <div class="text-4xl">{{ view.currentPlayerEmoji }}</div>
          <div class="text-xs font-bold text-white/75">輪到別人了，快先想好下一個不重複詞彙！</div>
        </div>

        <!-- 已接詞泡泡牆 / 個人紀錄 -->
        <div class="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-white/12 bg-black/28 p-3">
          <div class="mb-2 flex items-center justify-between text-[11px] font-black text-amber-200/90">
            <span>本輪已接詞（{{ view.roundWordCount }}）</span>
            <span>接詞 {{ view.myPasses }} · 失誤 {{ view.myMisses }}</span>
          </div>
          <div v-if="view.recentWords.length > 0" class="flex flex-wrap gap-1.5">
            <span
              v-for="item in view.recentWords"
              :key="item.id"
              class="rounded-full border border-white/18 bg-white/12 px-2.5 py-1 text-xs font-bold text-white"
            >
              {{ item.emoji }} {{ item.text }}
            </span>
          </div>
          <div v-else class="text-xs font-bold text-white/45">
            還沒人接詞，準備搶頭香！
          </div>
        </div>
      </template>
    </template>
  </div>
</template>
