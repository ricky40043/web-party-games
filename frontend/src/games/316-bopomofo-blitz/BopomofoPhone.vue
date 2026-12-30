<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import {
  MAX_WORD_LEN,
  normalizeWord,
  type BopomofoPlayerView,
} from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const TILE_COLORS = [
  'border-cyan-300/80 bg-cyan-500/25 text-cyan-50',
  'border-amber-300/80 bg-amber-500/25 text-amber-50',
  'border-pink-300/80 bg-pink-500/25 text-pink-50',
  'border-emerald-300/80 bg-emerald-500/25 text-emerald-50',
  'border-violet-300/80 bg-violet-500/25 text-violet-50',
]

const WORD_STYLE = {
  pending: { mark: '⏳', cls: 'border-amber-300/70 bg-amber-500/25 text-amber-100' },
  accepted: { mark: '✓', cls: 'border-emerald-300/70 bg-emerald-500/25 text-emerald-100' },
  rejected: { mark: '✕', cls: 'border-rose-300/50 bg-rose-500/20 text-rose-100' },
  expired: { mark: '未確認', cls: 'border-slate-300/50 bg-slate-500/25 text-slate-200' },
}

const draft = ref('')
const localError = ref('')
const buzzLock = ref(false)
const submitLock = ref(false)
const inputEl = ref<HTMLInputElement | null>(null)

const view = computed(() => (props.state.bopomofoView as BopomofoPlayerView | undefined) ?? null)

const isDanger = computed(() => view.value?.phase === 'playing' && view.value.remainingSec <= 4)
const normalizedLen = computed(() => normalizeWord(draft.value).length)
const errorMessage = computed(() => localError.value || view.value?.lastError || '')

// 換題、階段切換或伺服器更新搶答／錯誤訊息時解除本地鎖定
watch(
  () => [view.value?.round, view.value?.phase, view.value?.hasBuzzed],
  () => {
    buzzLock.value = false
    submitLock.value = false
    if (view.value?.phase !== 'playing') {
      draft.value = ''
      localError.value = ''
    }
  },
)

watch(
  () => [view.value?.lastError, view.value?.recentWords[0]?.id, view.value?.myPending?.text],
  () => {
    submitLock.value = false
  },
)

function handleBuzz() {
  if (
    props.disabled ||
    !props.sender ||
    !view.value ||
    view.value.phase !== 'playing' ||
    view.value.inputMode !== 0 ||
    view.value.hasBuzzed ||
    buzzLock.value
  ) return
  buzzLock.value = true
  props.sender.discrete('buzz', {})
}

function handleSubmitWord() {
  if (
    props.disabled ||
    !props.sender ||
    !view.value ||
    view.value.phase !== 'playing' ||
    view.value.inputMode !== 1 ||
    view.value.myPending ||
    submitLock.value
  ) return
  const cleaned = normalizeWord(draft.value)
  if (!cleaned) {
    localError.value = '請先輸入中文詞彙！'
    inputEl.value?.focus()
    return
  }
  if (!/^[\u4e00-\u9fff]+$/.test(cleaned)) {
    localError.value = '請只輸入中文字（不含英數或符號）！'
    inputEl.value?.focus()
    return
  }
  if (cleaned.length !== view.value.letterCount) {
    localError.value = `請輸入剛好 ${view.value.letterCount} 個字（目前 ${cleaned.length} 字）！`
    inputEl.value?.focus()
    return
  }
  localError.value = ''
  submitLock.value = true
  props.sender.discrete('answer', { text: cleaned })
  draft.value = ''
  inputEl.value?.focus()
}
</script>

<template>
  <div
    class="flex h-full w-full flex-col gap-3 overflow-hidden bg-gradient-to-b from-[#0b1736] via-[#1c1342] to-[#0a1022] p-3.5 text-white select-none"
    style="touch-action: manipulation;"
  >
    <div v-if="!view" class="grid flex-1 place-items-center text-center text-base font-bold text-white/75">
      ㄅㄆㄇ 正在同步注音題目…
    </div>

    <template v-else>
      <!-- 頂部狀態列 -->
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black">
        <span class="rounded-full bg-white/12 px-2.5 py-1">第 {{ view.round }}/{{ view.totalRounds }} 題</span>
        <span
          class="rounded-full border px-3 py-1 font-mono text-sm"
          :class="isDanger
            ? 'animate-pulse border-rose-300 bg-rose-500/40 text-rose-100'
            : 'border-cyan-300/60 bg-cyan-500/20 text-cyan-100'"
        >
          {{ view.phase === 'playing' ? `⏱ ${view.remainingSec}s` : view.phase === 'reveal' ? '揭曉中' : '已結束' }}
        </span>
        <span class="rounded-full bg-amber-400/20 px-2.5 py-1 text-amber-200">{{ view.myScore }} 分</span>
      </div>

      <!-- 注音聲母大字卡 -->
      <div
        class="shrink-0 rounded-3xl border border-white/18 bg-slate-950/45 px-3 py-3.5 text-center backdrop-blur"
        data-testid="bp-phone-symbols"
      >
        <div class="mb-2 text-[11px] font-black tracking-widest text-cyan-200/90">
          請用這 {{ view.letterCount }} 個聲母開頭造詞
        </div>
        <div class="flex items-center justify-center gap-2">
          <div
            v-for="(sym, idx) in view.symbols"
            :key="`${view.round}-${idx}`"
            class="grid place-items-center rounded-2xl border-2 font-black shadow-lg"
            :class="[
              TILE_COLORS[idx % TILE_COLORS.length],
              view.symbols.length <= 2
                ? 'h-20 w-20 text-5xl'
                : view.symbols.length === 3
                  ? 'h-16 w-16 text-4xl'
                  : view.symbols.length === 4
                    ? 'h-14 w-14 text-3xl'
                    : 'h-12 w-12 text-2xl',
            ]"
          >
            {{ sym }}
          </div>
        </div>
      </div>

      <!-- 揭曉畫面 -->
      <div
        v-if="view.phase === 'reveal' && view.reveal"
        class="flex flex-1 flex-col items-center justify-center gap-2.5 rounded-3xl border-2 p-4 text-center"
        :class="view.reveal.winnerId
          ? view.reveal.wonByMe
            ? 'border-emerald-300 bg-emerald-950/55'
            : 'border-cyan-300/60 bg-slate-900/60'
          : 'border-rose-300/60 bg-rose-950/50'"
      >
        <div class="text-5xl">{{ view.reveal.winnerId ? (view.reveal.wonByMe ? '🎉' : '👏') : '⏰' }}</div>
        <div class="text-xl font-black text-white">
          <template v-if="view.reveal.winnerId">
            {{ view.reveal.wonByMe ? '你搶先答對 +100！' : `${view.reveal.winnerEmoji} ${view.reveal.winnerName} +100` }}
          </template>
          <template v-else>{{ view.reveal.reason === 'skipped' ? '主持人換題' : '時間到！' }}</template>
        </div>
        <div v-if="view.reveal.expiredCount" class="text-sm font-bold text-rose-100">
          {{ view.reveal.expiredCount }} 個答案來不及確認，不計分
        </div>
        <div v-if="view.reveal.winningWord" class="rounded-full bg-white/15 px-3 py-1 text-base font-black text-emerald-200">
          「{{ view.reveal.winningWord }}」
        </div>
        <div class="mt-1 rounded-2xl bg-black/30 px-3 py-2 text-xs font-bold text-amber-200">
          💡 參考詞彙：{{ view.reveal.hint || '自由發揮' }}
        </div>
      </div>

      <!-- 結算畫面 -->
      <div
        v-else-if="view.phase === 'finished'"
        class="flex flex-1 flex-col items-center justify-center gap-2.5 rounded-3xl border border-amber-300/60 bg-white/10 p-5 text-center"
      >
        <div class="text-5xl">🏆</div>
        <div class="text-2xl font-black text-amber-200">挑戰結束！第 {{ view.myRank }} 名</div>
        <div class="font-mono text-4xl font-black text-white">{{ view.myScore }} 分</div>
        <div class="text-sm font-bold text-cyan-200">共答對 {{ view.myCorrect }} 題</div>
      </div>

      <!-- 進行中主互動區 -->
      <div
        v-else
        data-testid="bp-phone-panel"
        :data-phase="view.phase"
        :data-round="view.round"
        :data-mode="view.inputMode"
        :data-letter-count="view.letterCount"
        :data-has-buzzed="String(view.hasBuzzed)"
        class="flex min-h-0 flex-1 flex-col gap-3"
      >
        <!-- 模式 0：口頭搶答大按鈕 -->
        <template v-if="view.inputMode === 0">
          <div v-if="view.activeBuzzerId" class="shrink-0 rounded-2xl border border-amber-300/65 bg-amber-500/20 px-3 py-2 text-center text-sm font-black text-amber-100">
            {{ view.myBuzzOrder === 1
              ? '🎤 你是第一順位！快大聲說出詞彙！'
              : `✋ 目前由 ${view.activeBuzzerEmoji} ${view.activeBuzzerName} 搶答中` }}
          </div>

          <div class="flex min-h-0 flex-1 flex-col justify-center">
            <button
              type="button"
              data-testid="bp-buzz-btn"
              :disabled="disabled || buzzLock || view.hasBuzzed"
              class="flex h-full max-h-[270px] w-full flex-col items-center justify-center gap-2.5 rounded-3xl border-4 text-white shadow-2xl transition active:scale-95 disabled:opacity-70"
              :class="view.hasBuzzed
                ? view.myBuzzOrder === 1
                  ? 'border-yellow-200 bg-gradient-to-b from-amber-400 via-orange-500 to-rose-600 shadow-amber-400/50'
                  : 'border-sky-300/70 bg-gradient-to-b from-sky-700 to-indigo-900 shadow-sky-500/25'
                : 'border-amber-200/90 bg-gradient-to-b from-amber-400 via-orange-500 to-rose-600 shadow-orange-500/45'"
              @click="handleBuzz"
            >
              <span class="text-6xl leading-none">{{ view.hasBuzzed ? (view.myBuzzOrder === 1 ? '🎤' : '⏳') : '✋' }}</span>
              <span class="text-3xl font-black tracking-wide">
                {{ view.hasBuzzed ? `已搶答 #${view.myBuzzOrder}` : '我想到了！搶答！' }}
              </span>
              <span class="text-xs font-bold text-amber-50/90">
                {{ view.hasBuzzed
                  ? (view.myBuzzOrder === 1 ? '大聲念出你想到的詞彙！' : '若前方答錯會立刻換你！')
                  : '想到開頭相符的詞彙馬上拍下' }}
              </span>
            </button>
          </div>
        </template>

        <!-- 模式 1：手機打字搶答 -->
        <template v-else>
          <form class="flex shrink-0 flex-col gap-2.5" @submit.prevent="handleSubmitWord">
            <div class="relative">
              <input
                ref="inputEl"
                v-model="draft"
                type="text"
                data-testid="bp-text-input"
                :maxlength="MAX_WORD_LEN"
                :disabled="disabled || submitLock || !!view.myPending"
                :placeholder="`輸入 ${view.letterCount} 個中文字…`"
                autocomplete="off"
                class="w-full rounded-2xl border-2 border-cyan-300/70 bg-black/50 px-4 py-3.5 pr-20 text-lg font-black text-white placeholder-white/40 outline-none focus:border-amber-300"
                @input="localError = ''"
              />
              <span
                class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-full px-2.5 py-0.5 text-xs font-black"
                :class="normalizedLen === view.letterCount ? 'bg-emerald-500/35 text-emerald-200' : 'bg-white/12 text-white/75'"
              >
                {{ normalizedLen }}/{{ view.letterCount }} 字
              </span>
            </div>

            <div v-if="view.myPending" data-testid="bp-my-pending" class="rounded-xl bg-amber-400/25 px-3 py-2 text-center text-sm font-black text-amber-100">
              ⏳「{{ view.myPending.text }}」等主持人確認（第 {{ view.myPending.order }} 位）
            </div>
            <div v-else-if="errorMessage" class="rounded-xl bg-rose-500/35 px-3 py-1.5 text-center text-xs font-black text-rose-100">
              ⚠️ {{ errorMessage }}
            </div>

            <button
              type="submit"
              data-testid="bp-text-submit"
              :disabled="disabled || submitLock || !!view.myPending"
              class="w-full rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-500 to-indigo-500 py-4 text-xl font-black text-slate-950 shadow-lg shadow-cyan-500/35 active:scale-95 disabled:opacity-55"
            >
              🚀 送出詞彙搶答！
            </button>
          </form>

          <!-- 本題即時投稿紀錄 -->
          <div class="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-white/12 bg-black/25 p-3">
            <div class="mb-2 text-[11px] font-black text-cyan-200/90">即時詞牆（參考詞自動 +100，其他由主持人確認）</div>
            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="item in view.recentWords"
                :key="item.id"
                class="rounded-full border px-2.5 py-1 text-xs font-bold"
                :class="WORD_STYLE[item.status].cls"
              >
                {{ item.emoji }} {{ item.text }} {{ WORD_STYLE[item.status].mark }}
              </span>
              <span v-if="view.recentWords.length === 0" class="text-xs font-bold text-white/45">
                搶先送出符合聲母的詞彙！
              </span>
            </div>
          </div>
        </template>

        <!-- 上一題非阻塞回顧提示 -->
        <div
          v-if="view.lastSummary"
          class="shrink-0 truncate rounded-xl border border-amber-300/25 bg-black/30 px-3 py-1.5 text-center text-[11px] font-bold text-amber-200/90"
        >
          上題「{{ view.lastSummary.initials }}」參考：{{ view.lastSummary.hint }}
        </div>
      </div>
    </template>
  </div>
</template>
