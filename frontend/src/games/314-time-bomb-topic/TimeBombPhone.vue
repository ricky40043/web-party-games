<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import { heatLabel, MAX_ANSWER_LEN, themeLabel, type TimeBombPlayerView } from './logic'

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

const view = computed(() => (props.state.timeBombView as TimeBombPlayerView | undefined) ?? null)

const heatBadge = computed(() => {
  const heat = view.value?.heat ?? 'calm'
  if (heat === 'hot') return { text: `🔥 ${heatLabel(heat)}`, cls: 'bg-rose-500/35 border-rose-300/70 text-rose-100 animate-pulse' }
  if (heat === 'warm') return { text: `🟠 ${heatLabel(heat)}`, cls: 'bg-orange-500/30 border-orange-300/60 text-orange-100' }
  return { text: `🟡 ${heatLabel(heat)}`, cls: 'bg-amber-400/20 border-amber-300/45 text-amber-100' }
})

const bgClass = computed(() => {
  if (!view.value) return 'from-[#1a1026] via-[#221126] to-[#0f1020]'
  if (view.value.phase === 'boom' && view.value.boom) {
    return view.value.boom.explodedOnMe
      ? 'from-[#4c0519] via-[#7f1d1d] to-[#1f060a]'
      : 'from-[#064e3b] via-[#065f46] to-[#052e23]'
  }
  if (view.value.isHolder) {
    if (view.value.heat === 'hot') return 'from-[#4c0519] via-[#7c1d12] to-[#1e0811]'
    if (view.value.heat === 'warm') return 'from-[#431407] via-[#7c2d12] to-[#1c0c10]'
    return 'from-[#3b1510] via-[#4a1c17] to-[#170f1d]'
  }
  return 'from-[#121629] via-[#1a1c34] to-[#0d1120]'
})

// 回合、持彈者或送出後清空草稿與鎖定狀態
watch(
  () => [view.value?.round, view.value?.holderId, view.value?.passCount, view.value?.isHolder],
  () => {
    sendingLock.value = false
    if (!view.value?.isHolder) {
      draft.value = ''
      localError.value = ''
    }
  },
)

// 收到伺服器錯誤提示（例如重複答案）時解鎖讓持彈者馬上重打
watch(
  () => view.value?.lastError,
  (msg) => {
    if (msg) sendingLock.value = false
  },
)

function handlePass() {
  if (props.disabled || !props.sender || !view.value || !view.value.isHolder || view.value.inputMode !== 0 || sendingLock.value) return
  sendingLock.value = true
  props.sender.discrete('pass')
}

function handleSubmitText() {
  if (props.disabled || !props.sender || !view.value || !view.value.isHolder || view.value.inputMode !== 1 || sendingLock.value) return
  const cleaned = draft.value.trim()
  if (!cleaned) {
    localError.value = '請先輸入一個答案！'
    inputEl.value?.focus()
    return
  }
  if (cleaned.length > MAX_ANSWER_LEN) {
    localError.value = `請保持在 ${MAX_ANSWER_LEN} 字以內！`
    return
  }
  localError.value = ''
  sendingLock.value = true
  props.sender.discrete('answer', { text: cleaned })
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
      正在同步炸彈狀態…
    </div>

    <template v-else>
      <!-- 頂部狀態列：絕不顯示精確引信毫秒，僅顯示熱度階段 -->
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black">
        <span class="rounded-full bg-white/12 px-2.5 py-1">第 {{ view.round }}/{{ view.totalRounds }} 回合</span>
        <span class="rounded-full border px-2.5 py-1" :class="heatBadge.cls">{{ heatBadge.text }}</span>
        <span class="rounded-full bg-amber-400/20 px-2.5 py-1 text-amber-200">{{ view.myScore }} 分</span>
      </div>

      <!-- 話題卡 -->
      <div
        class="shrink-0 rounded-2xl border border-white/20 bg-black/30 px-3.5 py-3 text-center backdrop-blur"
        data-testid="tb-topic"
      >
        <div class="text-[11px] font-bold tracking-widest text-amber-200/90">
          {{ view.topic.icon }} {{ view.topic.pack }}・{{ themeLabel(view.theme) }}
        </div>
        <div class="mt-1 text-xl font-black leading-snug text-white">
          {{ view.topic.text }}
        </div>
      </div>

      <!-- 爆炸揭曉畫面 -->
      <div
        v-if="view.phase === 'boom' && view.boom"
        class="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl border-2 p-5 text-center"
        :class="view.boom.explodedOnMe ? 'border-rose-300 bg-rose-950/60' : 'border-emerald-300/70 bg-emerald-950/50'"
      >
        <div class="text-6xl">{{ view.boom.explodedOnMe ? '💥' : '🎉' }}</div>
        <div class="text-2xl font-black" :class="view.boom.explodedOnMe ? 'text-rose-200' : 'text-emerald-200'">
          {{ view.boom.explodedOnMe ? '炸彈在你手上爆了！' : '驚險存活！+100 分' }}
        </div>
        <div class="text-sm font-bold text-white/85">
          {{ view.boom.victimEmoji }} {{ view.boom.victimName }} 中彈・撐了 {{ view.boom.fuseDurationSec }} 秒
        </div>
        <div v-if="view.inputMode === 1" class="text-xs font-bold text-white/70">
          本回合共喊出 {{ view.boom.answerCount }} 個不重複答案
        </div>
      </div>

      <!-- 結算完成畫面 -->
      <div
        v-else-if="view.phase === 'finished'"
        class="flex flex-1 flex-col items-center justify-center gap-3 rounded-3xl border border-amber-300/50 bg-white/10 p-5 text-center"
      >
        <div class="text-5xl">🏆</div>
        <div class="text-2xl font-black text-amber-200">全部回合結束！</div>
        <div class="font-mono text-4xl font-black text-white">{{ view.myScore }} 分</div>
        <div class="text-sm font-bold text-rose-200">爆炸 {{ view.myBooms }} 次・傳棒 {{ view.myPasses }} 次</div>
      </div>

      <!-- 進行中：主互動面板 -->
      <div
        v-else
        data-testid="tb-turn-panel"
        :data-is-holder="String(view.isHolder)"
        class="flex min-h-0 flex-1 flex-col gap-3"
      >
        <!-- 輪到我持彈 -->
        <template v-if="view.isHolder">
          <div class="shrink-0 rounded-2xl border-2 border-amber-300/80 bg-black/35 px-3 py-2 text-center">
            <div class="text-base font-black text-amber-200 animate-pulse">
              💣 炸彈在你手上！{{ view.inputMode === 0 ? '快喊出答案並交棒！' : '快打字送出答案！' }}
            </div>
          </div>

          <!-- 模式 0：現場口頭交棒 -->
          <div v-if="view.inputMode === 0" class="flex min-h-0 flex-1 flex-col justify-center">
            <button
              type="button"
              data-testid="tb-pass-btn"
              :disabled="disabled || sendingLock"
              class="flex h-full max-h-[260px] w-full flex-col items-center justify-center gap-2 rounded-3xl border-4 border-amber-200/80 bg-gradient-to-b from-orange-400 via-red-500 to-rose-700 text-white shadow-[0_14px_38px_rgba(244,63,94,0.55)] active:scale-95 disabled:opacity-55"
              @click="handlePass"
            >
              <span class="text-6xl leading-none">💣</span>
              <span class="text-3xl font-black tracking-wide">交給下一位！</span>
              <span class="text-xs font-bold text-amber-100/90">口頭講完符合話題的答案後按下</span>
            </button>
          </div>

          <!-- 模式 1：手機打字作答 -->
          <form
            v-else
            class="flex flex-col gap-2.5"
            @submit.prevent="handleSubmitText"
          >
            <input
              ref="inputEl"
              v-model="draft"
              type="text"
              data-testid="tb-text-input"
              :maxlength="MAX_ANSWER_LEN"
              :disabled="disabled || sendingLock"
              placeholder="輸入符合話題的答案…"
              autocomplete="off"
              class="w-full rounded-2xl border-2 border-amber-300/70 bg-black/50 px-4 py-3.5 text-lg font-black text-white placeholder-white/40 outline-none focus:border-amber-200"
              @input="localError = ''"
            />
            <div v-if="errorMessage" class="rounded-xl bg-rose-500/35 px-3 py-1.5 text-center text-xs font-black text-rose-100">
              ⚠️ {{ errorMessage }}
            </div>
            <button
              type="submit"
              data-testid="tb-text-submit"
              :disabled="disabled || sendingLock"
              class="w-full rounded-2xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 py-4 text-xl font-black text-slate-950 shadow-lg shadow-orange-500/35 active:scale-95 disabled:opacity-50"
            >
              💣 送出答案並傳棒！
            </button>
          </form>
        </template>

        <!-- 等待他人持彈 -->
        <div
          v-else
          class="flex shrink-0 flex-col items-center gap-1.5 rounded-3xl border border-white/15 bg-white/8 px-4 py-5 text-center"
        >
          <div class="text-5xl">{{ view.holderEmoji }}</div>
          <div class="text-xs font-bold tracking-widest text-white/60">目前持彈玩家</div>
          <div class="text-2xl font-black" :style="{ color: view.holderHex }">{{ view.holderName }}</div>
          <div class="text-xs font-bold text-white/70">準備接棒！想好下一個答案</div>
        </div>

        <!-- 已喊過答案清單（打字模式）或個人戰績 -->
        <div class="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-white/12 bg-black/25 p-3">
          <div class="mb-2 flex items-center justify-between text-[11px] font-black text-amber-200/90">
            <span>{{ view.inputMode === 1 ? '本回合已答過（勿重複）' : '本回合接棒進度' }}</span>
            <span>已傳 {{ view.passCount }} 次・爆炸 {{ view.myBooms }} 次</span>
          </div>

          <div v-if="view.inputMode === 1" class="flex flex-wrap gap-1.5">
            <span
              v-for="(word, idx) in view.recentAnswers"
              :key="idx"
              class="rounded-full border border-white/18 bg-white/12 px-2.5 py-1 text-xs font-bold text-white"
            >
              {{ word }}
            </span>
            <span v-if="view.recentAnswers.length === 0" class="text-xs font-bold text-white/45">
              還沒人作答，搶先喊出第一個！
            </span>
          </div>

          <div v-else class="flex flex-col gap-1.5">
            <div
              v-for="row in view.standings"
              :key="row.id"
              class="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-bold"
              :class="row.isHolder ? 'bg-orange-500/25 text-white ring-1 ring-orange-300/70' : 'bg-white/6 text-white/80'"
            >
              <span class="truncate">{{ row.rank }}. {{ row.emoji }} {{ row.name }} {{ row.isHolder ? '💣' : '' }}</span>
              <span class="shrink-0 font-mono text-amber-200">{{ row.score }}分 · 💥{{ row.booms }}</span>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
