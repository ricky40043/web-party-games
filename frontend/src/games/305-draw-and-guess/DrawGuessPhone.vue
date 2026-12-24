<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import InkCanvas from './InkCanvas.vue'
import { INK_PALETTE, type DrawGuessPlayerView, type InkStroke } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const view = computed(() => (props.state.drawGuessView as DrawGuessPlayerView | undefined) ?? null)
const color = ref<string>(INK_PALETTE[0])
const width = ref<number>(12)
const guessText = ref('')
const localStrokes = ref<InkStroke[]>([])
const localTick = ref(0)

// 每次換題（seq 改變）就清空本地畫布
watch(
  () => view.value?.seq,
  () => {
    localStrokes.value = []
    localTick.value++
    guessText.value = ''
  },
)

function sendChunk(payload: { id: number; c: string; w: number; pts: number[] }) {
  if (props.disabled || !props.sender || !view.value || view.value.phase !== 'drawing' || view.value.role !== 'drawer') return
  props.sender.discrete('ink', { seq: view.value.seq, ...payload })
}

function undo() {
  if (props.disabled || !props.sender || !view.value || localStrokes.value.length === 0) return
  localStrokes.value.pop()
  localTick.value++
  props.sender.discrete('ink_edit', { seq: view.value.seq, op: 'undo' })
}

function clearAll() {
  if (props.disabled || !props.sender || !view.value) return
  localStrokes.value = []
  localTick.value++
  props.sender.discrete('ink_edit', { seq: view.value.seq, op: 'clear' })
}

function submitGuess() {
  const text = guessText.value.trim()
  if (!text || props.disabled || !props.sender || !view.value || view.value.alreadyCorrect || view.value.phase !== 'drawing') return
  props.sender.discrete('guess', { text })
  guessText.value = ''
}

function skipPrompt() {
  if (props.disabled || !props.sender || view.value?.role !== 'describer') return
  props.sender.discrete('skip', {})
}

function endTurn() {
  if (props.disabled || !props.sender || view.value?.role !== 'describer') return
  props.sender.discrete('reveal', {})
}

function award(playerId: string) {
  if (props.disabled || !props.sender || view.value?.role !== 'describer') return
  props.sender.discrete('award', { playerId })
}
</script>

<template>
  <div class="flex h-full w-full flex-col gap-2 overflow-hidden bg-gradient-to-b from-[#172554] via-[#1e293b] to-[#0f172a] p-3 text-white">
    <div v-if="!view" class="grid flex-1 place-items-center text-base font-bold text-white/70">正在準備畫布…</div>
    <template v-else>
      <div class="flex shrink-0 items-center justify-between gap-2 text-xs font-black">
        <span class="rounded-full bg-white/15 px-2.5 py-1">第 {{ view.turnNumber }}/{{ view.totalRounds }} 回合<template v-if="view.myGroup">・{{ view.myGroup }}</template></span>
        <span class="rounded-full bg-amber-400/20 px-2.5 py-1 text-amber-200">{{ view.score }} 分</span>
        <span v-if="view.phase === 'drawing'" class="rounded-full px-2.5 py-1" :class="view.remainingSec <= 10 ? 'bg-rose-500 text-white' : 'bg-cyan-500/25 text-cyan-200'">
          {{ view.remainingSec }}s
        </span>
      </div>

      <!-- 揭曉畫面 -->
      <div v-if="view.phase !== 'drawing'" class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-3xl bg-white/10 p-4 text-center">
        <div class="text-sm font-bold text-amber-200">本回合答案揭曉</div>
        <div class="text-4xl font-black text-white">{{ view.answer }}</div>
        <div v-if="view.answerSvg" class="h-44 w-44 rounded-2xl bg-white p-2 shadow-lg" v-html="view.answerSvg"></div>
        <div class="text-sm font-bold text-white/80">目前總分：{{ view.score }} 分</div>
      </div>

      <!-- 描述者視圖 -->
      <div v-else-if="view.role === 'describer'" class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        <div class="flex flex-col items-center gap-2 rounded-3xl border-2 border-amber-300/60 bg-amber-400/10 p-3 text-center">
          <div class="text-xs font-black text-amber-200">📣 你是描述者！口頭形容給大家畫</div>
          <div class="text-3xl font-black">{{ view.answer }}</div>
          <div v-if="view.answerSvg" class="h-36 w-36 rounded-2xl bg-white p-2 shadow" v-html="view.answerSvg"></div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="dg-skip"
            class="rounded-xl bg-white/15 py-2.5 text-sm font-black disabled:opacity-40"
            :disabled="disabled || view.correctIds.length > 0"
            @click="skipPrompt"
          >
            🔄 換一題
          </button>
          <button
            type="button"
            data-testid="dg-reveal"
            class="rounded-xl bg-rose-500 py-2.5 text-sm font-black"
            :disabled="disabled"
            @click="endTurn"
          >
            🏁 提早揭曉
          </button>
        </div>
        <div class="rounded-2xl bg-white/10 p-2.5">
          <div class="mb-2 text-xs font-bold text-white/75">若有人口頭猜中，可直接點擊判對：</div>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="d in view.drawers"
              :key="d.id"
              type="button"
              data-testid="dg-award-btn"
              class="rounded-xl border px-2 py-2 text-sm font-black disabled:opacity-50"
              :class="d.correct ? 'border-emerald-300 bg-emerald-500/30' : 'border-white/20 bg-white/10'"
              :disabled="disabled || d.correct"
              @click="award(d.id)"
            >
              {{ d.correct ? '✅ ' : '🎯 ' }}{{ d.name }}
            </button>
          </div>
        </div>
      </div>

      <!-- 畫家／猜題者視圖 -->
      <div v-else class="flex min-h-0 flex-1 flex-col gap-2">
        <div class="text-center text-xs font-bold text-cyan-200">
          聽「{{ view.describerName }}」形容邊畫邊猜！
        </div>

        <div data-testid="dg-canvas-wrap" class="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
          <InkCanvas
            :strokes="localStrokes"
            :tick="localTick"
            :editable="!disabled"
            :color="color"
            :width="width"
            @chunk="sendChunk"
            @local-change="localTick++"
          />
        </div>

        <div class="flex shrink-0 flex-wrap items-center justify-between gap-1.5 rounded-2xl bg-white/10 px-2 py-1.5">
          <div class="flex items-center gap-1.5">
            <button
              v-for="c in INK_PALETTE"
              :key="c"
              type="button"
              class="h-6 w-6 rounded-full border-2"
              :class="color === c ? 'scale-110 border-amber-300' : 'border-white/30'"
              :style="{ background: c }"
              :aria-label="'顏色 ' + c"
              @click="color = c"
            />
          </div>
          <div class="flex items-center gap-1">
            <button
              v-for="w in [6, 12, 24]"
              :key="w"
              type="button"
              class="rounded-lg px-2 py-1 text-xs font-black"
              :class="width === w ? 'bg-amber-400 text-slate-950' : 'bg-white/15'"
              @click="width = w"
            >
              {{ w === 6 ? '細' : w === 12 ? '中' : '粗' }}
            </button>
            <button type="button" class="rounded-lg bg-white/15 px-2 py-1 text-xs font-black" @click="undo">復原</button>
            <button type="button" class="rounded-lg bg-rose-500/70 px-2 py-1 text-xs font-black" @click="clearAll">清空</button>
          </div>
        </div>

        <form class="flex shrink-0 gap-2" @submit.prevent="submitGuess">
          <input
            v-if="!view.alreadyCorrect"
            v-model="guessText"
            data-testid="dg-guess-input"
            type="text"
            maxlength="30"
            placeholder="輸入你猜的答案…"
            class="min-w-0 flex-1 rounded-xl border border-white/25 bg-white/10 px-3 py-2.5 text-sm font-bold text-white placeholder-white/45 outline-none focus:border-amber-300"
            :disabled="disabled"
          />
          <div v-else class="flex-1 rounded-xl bg-emerald-500/35 px-3 py-2.5 text-center text-sm font-black text-emerald-200">
            🎉 你已經答對了！等待揭曉…
          </div>
          <button
            v-if="!view.alreadyCorrect"
            type="submit"
            data-testid="dg-guess-submit"
            class="rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 disabled:opacity-40"
            :disabled="disabled || !guessText.trim()"
          >
            猜題
          </button>
        </form>
      </div>
    </template>
  </div>
</template>
