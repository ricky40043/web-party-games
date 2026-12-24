<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import type { Arena1A2BPlayerView } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const view = computed(() => (props.state.arena1a2bView as Arena1A2BPlayerView | undefined) ?? null)
const draft = ref('')
const hideSecret = ref(false)
const localError = ref<string | null>(null)
let lastPointerAt = 0

const digits = computed(() => view.value?.digits ?? 4)
const allowDuplicate = computed(() => view.value?.allowDuplicate ?? false)
const canInput = computed(() => {
  if (props.disabled || !props.sender || !view.value) return false
  if (view.value.phase === 'setup') return true
  if (view.value.phase === 'guessing') return !view.value.solved
  return false
})

const displayCode = computed(() => {
  if (!view.value) return ''
  if (view.value.phase === 'setup' && view.value.hasSecret && draft.value.length === 0) {
    return hideSecret.value ? '•'.repeat(digits.value) : (view.value.mySecret ?? '')
  }
  return draft.value
})

const errorText = computed(() => localError.value ?? view.value?.lastError ?? null)

watch(
  () => view.value?.phase,
  () => {
    draft.value = ''
    localError.value = null
  },
)

function isDigitDisabled(digit: string): boolean {
  if (!canInput.value) return true
  if (draft.value.length >= digits.value) return true
  if (!allowDuplicate.value && draft.value.includes(digit)) return true
  return false
}

function guardAction(source: 'pointer' | 'click', fn: () => void) {
  const now = Date.now()
  if (source === 'pointer') {
    lastPointerAt = now
    fn()
    return
  }
  if (now - lastPointerAt < 400) return
  fn()
}

function pressDigit(digit: string) {
  if (!canInput.value) return
  localError.value = null
  if (draft.value.length >= digits.value) return
  if (!allowDuplicate.value && draft.value.includes(digit)) {
    localError.value = '不重複模式下不可輸入相同數字'
    return
  }
  draft.value += digit
}

function clearOne() {
  if (!canInput.value) return
  localError.value = null
  if (draft.value.length > 0) {
    draft.value = draft.value.slice(0, -1)
  }
}

function submitRandomSecret() {
  if (props.disabled || !props.sender || view.value?.phase !== 'setup') return
  localError.value = null
  draft.value = ''
  props.sender.discrete('randomSecret', {})
}

function submitCode() {
  if (!canInput.value || !view.value) return
  const code = draft.value
  if (code.length !== digits.value) {
    localError.value = `請先輸入滿 ${digits.value} 位數字`
    return
  }
  if (!allowDuplicate.value && new Set(code).size !== digits.value) {
    localError.value = '每位數字不可重複'
    return
  }
  localError.value = null
  if (view.value.phase === 'setup') {
    props.sender?.discrete('setSecret', { code })
    draft.value = ''
  } else if (view.value.phase === 'guessing') {
    props.sender?.discrete('guess', { code })
    draft.value = ''
  }
}

function badgeClass(a: number, b: number, total: number): string {
  if (a === total) return 'bg-emerald-500 text-slate-950'
  if (a >= total - 1) return 'bg-rose-500 text-white'
  if (a >= 1) return 'bg-amber-400 text-slate-950'
  if (b >= 2) return 'bg-cyan-500 text-slate-950'
  return 'bg-slate-600/80 text-white/90'
}
</script>

<template>
  <div
    class="flex h-full w-full flex-col gap-2 bg-gradient-to-b from-[#0b132b] via-[#131a3a] to-[#0f172a] p-3 text-white select-none"
    data-testid="a1b-phase"
    :data-phase="view?.phase ?? 'loading'"
    :data-digits="digits"
    :data-allow-dup="allowDuplicate ? '1' : '0'"
    :data-ready="view?.hasSecret ? 'true' : 'false'"
    :data-solved="view?.solved ? 'true' : 'false'"
  >
    <div v-if="!view" class="grid flex-1 place-items-center text-center text-lg font-bold text-white/75">
      正在進入 1A2B 競技場…
    </div>

    <template v-else>
      <!-- 頂部狀態列 -->
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black">
        <span class="rounded-full bg-cyan-400/20 px-2.5 py-1 text-cyan-200">
          {{ view.phase === 'setup' ? '設定密碼' : view.phase === 'guessing' ? '對戰破解' : '結算揭曉' }}
          ・{{ digits }}位{{ allowDuplicate ? '可重複' : '不重複' }}
        </span>
        <span
          class="rounded-full px-2.5 py-1"
          :class="
            (view.phase === 'setup' ? view.setupRemainingSec : view.remainingSec) <= 10
              ? 'bg-rose-500/85 text-white'
              : 'bg-white/15 text-white'
          "
        >
          {{ view.phase === 'setup' ? `${view.setupRemainingSec}s` : view.phase === 'guessing' ? `${view.remainingSec}s` : `#${view.rank}` }}
        </span>
      </div>

      <!-- SETUP 階段 -->
      <template v-if="view.phase === 'setup'">
        <div class="flex flex-col gap-2 rounded-2xl border border-cyan-300/35 bg-white/10 p-3 text-center">
          <div class="text-sm font-black text-cyan-200">
            {{ view.hasSecret ? '🔒 密碼已鎖定（可重新輸入覆蓋）' : `秘密設定你的 ${digits} 位數密碼` }}
          </div>
          <div class="flex items-center justify-center gap-2">
            <div
              v-for="idx in digits"
              :key="idx"
              class="grid h-14 w-12 place-items-center rounded-xl border-2 text-3xl font-black"
              :class="
                draft[idx - 1]
                  ? 'border-cyan-300 bg-cyan-400/25 text-white'
                  : view.hasSecret
                    ? 'border-emerald-300/70 bg-emerald-500/20 text-emerald-100'
                    : 'border-white/25 bg-black/25 text-white/30'
              "
            >
              {{ displayCode[idx - 1] ?? '•' }}
            </div>
          </div>

          <div class="flex items-center justify-center gap-2">
            <button
              type="button"
              data-testid="a1b-random-secret"
              class="rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2 text-sm font-black text-slate-950 shadow-lg active:scale-95 disabled:opacity-40"
              :disabled="disabled || !sender"
              @pointerdown.prevent="guardAction('pointer', submitRandomSecret)"
              @click="guardAction('click', submitRandomSecret)"
            >
              🎲 隨機生成並鎖定
            </button>
            <button
              v-if="view.hasSecret"
              type="button"
              class="rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white/90"
              @pointerdown.prevent="guardAction('pointer', () => (hideSecret = !hideSecret))"
              @click="guardAction('click', () => (hideSecret = !hideSecret))"
            >
              {{ hideSecret ? '👁 顯示' : '🙈 隱藏' }}
            </button>
          </div>

          <div class="text-xs font-bold text-white/75">
            出題就緒 {{ view.readyCount }}/{{ view.totalPlayers }} ・ 你的對手「{{ view.targetName }}」{{ view.targetReady ? '已設好' : '設定中' }}
          </div>
        </div>
        <div class="min-h-0 flex-1 grid place-items-center text-center text-xs font-bold text-white/60">
          <span v-if="errorText" class="rounded-xl bg-rose-500/30 px-3 py-2 text-rose-200">{{ errorText }}</span>
          <span v-else>全員鎖定密碼或倒數結束後立即開戰！</span>
        </div>
      </template>

      <!-- GUESSING 階段 -->
      <template v-else-if="view.phase === 'guessing'">
        <div class="grid shrink-0 grid-cols-2 gap-2 text-xs">
          <div class="rounded-xl border border-cyan-300/35 bg-cyan-500/15 px-2.5 py-2">
            <div class="truncate font-bold text-cyan-200">🎯 猜 {{ view.targetName }}</div>
            <div class="mt-0.5 text-sm font-black">最佳 {{ view.bestText }}（{{ view.guesses.length }}次）</div>
          </div>
          <div class="rounded-xl border border-rose-300/35 bg-rose-500/15 px-2.5 py-2">
            <div class="truncate font-bold text-rose-200">🛡️ {{ view.attackerName }} 猜我</div>
            <div class="mt-0.5 text-sm font-black">
              {{ view.attackerSolved ? '💥 已被破解' : `${view.attackerGuessCount}次・${view.attackerBestText}` }}
            </div>
          </div>
        </div>

        <div v-if="view.solved" class="shrink-0 rounded-2xl border border-emerald-300/60 bg-emerald-500/25 px-3 py-3 text-center">
          <div class="text-lg font-black text-emerald-200">🎉 成功破解對手密碼！</div>
          <div class="mt-0.5 text-sm font-bold text-white">
            共 {{ view.guesses.length }} 次・耗時 {{ view.finishTimeSec?.toFixed(1) }}s・暫定 {{ view.score }} 分（#{{ view.rank }}）
          </div>
        </div>
        <div v-else class="flex shrink-0 flex-col items-center gap-1">
          <div class="flex items-center justify-center gap-2">
            <div
              v-for="idx in digits"
              :key="idx"
              class="grid h-12 w-12 place-items-center rounded-xl border-2 text-2xl font-black"
              :class="draft[idx - 1] ? 'border-amber-300 bg-amber-400/20 text-white' : 'border-white/25 bg-black/25 text-white/30'"
            >
              {{ draft[idx - 1] ?? '_' }}
            </div>
          </div>
          <div class="h-4 text-xs font-bold text-rose-300">{{ errorText ?? '' }}</div>
        </div>

        <!-- 自己的猜測歷史 -->
        <div class="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-white/15 bg-black/25 p-2">
          <div v-if="view.guesses.length === 0" class="grid h-full place-items-center text-xs font-bold text-white/50">
            在下方數字鍵盤輸入 {{ digits }} 位數開始推理！
          </div>
          <div v-else class="flex flex-col gap-1.5">
            <div
              v-for="g in [...view.guesses].reverse()"
              :key="g.index"
              class="flex items-center justify-between rounded-xl bg-white/10 px-3 py-1.5 text-sm font-black"
            >
              <span class="w-8 text-xs text-white/60">#{{ g.index }}</span>
              <span class="tracking-[0.25em] text-lg">{{ g.guess }}</span>
              <span class="rounded-full px-2.5 py-0.5 text-xs font-black" :class="badgeClass(g.a, g.b, digits)">
                {{ g.a }}A{{ g.b }}B
              </span>
            </div>
          </div>
        </div>
      </template>

      <!-- ENDED 階段 -->
      <template v-else>
        <div class="flex flex-col gap-2 rounded-2xl border border-amber-300/60 bg-amber-500/20 p-3 text-center">
          <div class="text-2xl font-black text-amber-200">🏆 第 {{ view.rank }} 名・{{ view.score }} 分</div>
          <div class="text-sm font-bold text-white">
            {{ view.solved ? `成功破解（${view.guesses.length} 次・${view.finishTimeSec?.toFixed(1)}s）` : `未破解・最佳 ${view.bestText}` }}
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 text-center text-xs">
          <div class="rounded-xl bg-white/10 p-2.5">
            <div class="text-white/70">你猜「{{ view.targetName }}」的答案</div>
            <div class="mt-1 text-2xl font-black tracking-[0.2em] text-cyan-200">{{ view.targetSecretReveal ?? '----' }}</div>
          </div>
          <div class="rounded-xl bg-white/10 p-2.5">
            <div class="text-white/70">你設定的秘密密碼</div>
            <div class="mt-1 text-2xl font-black tracking-[0.2em] text-amber-200">{{ view.mySecret ?? '----' }}</div>
          </div>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-white/15 bg-black/25 p-2">
          <div v-for="g in [...view.guesses].reverse()" :key="g.index" class="mb-1.5 flex items-center justify-between rounded-xl bg-white/10 px-3 py-1.5 text-sm font-black">
            <span class="w-8 text-xs text-white/60">#{{ g.index }}</span>
            <span class="tracking-[0.25em] text-lg">{{ g.guess }}</span>
            <span class="rounded-full px-2.5 py-0.5 text-xs font-black" :class="badgeClass(g.a, g.b, digits)">
              {{ g.a }}A{{ g.b }}B
            </span>
          </div>
        </div>
      </template>

      <!-- 共用數字鍵盤（setup 與尚未破解的 guessing 顯示） -->
      <div v-if="view.phase === 'setup' || (view.phase === 'guessing' && !view.solved)" class="grid shrink-0 grid-cols-3 gap-2">
        <button
          v-for="d in ['1', '2', '3', '4', '5', '6', '7', '8', '9']"
          :key="d"
          type="button"
          :data-testid="`a1b-key-${d}`"
          class="h-12 rounded-xl border border-white/20 bg-white/15 text-xl font-black text-white shadow active:scale-95 active:bg-cyan-400/40 disabled:opacity-30"
          :disabled="isDigitDisabled(d)"
          @pointerdown.prevent="guardAction('pointer', () => pressDigit(d))"
          @click="guardAction('click', () => pressDigit(d))"
        >
          {{ d }}
        </button>

        <button
          type="button"
          data-testid="a1b-clear"
          class="h-12 rounded-xl border border-rose-300/30 bg-rose-500/25 text-base font-black text-rose-100 active:scale-95 disabled:opacity-35"
          :disabled="!canInput || draft.length === 0"
          @pointerdown.prevent="guardAction('pointer', clearOne)"
          @click="guardAction('click', clearOne)"
        >
          ⌫ 退格
        </button>

        <button
          type="button"
          data-testid="a1b-key-0"
          class="h-12 rounded-xl border border-white/20 bg-white/15 text-xl font-black text-white shadow active:scale-95 active:bg-cyan-400/40 disabled:opacity-30"
          :disabled="isDigitDisabled('0')"
          @pointerdown.prevent="guardAction('pointer', () => pressDigit('0'))"
          @click="guardAction('click', () => pressDigit('0'))"
        >
          0
        </button>

        <button
          type="button"
          data-testid="a1b-submit"
          class="h-12 rounded-xl border border-emerald-200/60 bg-gradient-to-r from-emerald-400 to-cyan-400 text-base font-black text-slate-950 shadow-lg active:scale-95 disabled:opacity-35"
          :disabled="!canInput || draft.length !== digits"
          @pointerdown.prevent="guardAction('pointer', submitCode)"
          @click="guardAction('click', submitCode)"
        >
          {{ view.phase === 'setup' ? '🔒 鎖定' : '🚀 送出' }}
        </button>
      </div>
    </template>
  </div>
</template>
