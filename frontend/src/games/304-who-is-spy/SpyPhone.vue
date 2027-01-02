<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InputSender } from '@/sdk/input'
import type { ControllerConfig, ControllerState } from '@/sdk/types'
import type { SpyPlayerView } from './logic'

const props = defineProps<{
  config: ControllerConfig
  state: ControllerState
  sender: InputSender | null
  disabled?: boolean
}>()

const peek = ref(false)
const view = computed(() => (props.state.spyView as SpyPlayerView | undefined) ?? null)

function markReady() {
  if (props.disabled || !props.sender || !view.value || view.value.ready) return
  props.sender.discrete('ready', {})
}

function doneSpeaking() {
  if (props.disabled || !props.sender || !view.value?.isMyTurn) return
  props.sender.discrete('done_speaking', {})
}

function vote(targetId: string) {
  if (props.disabled || !props.sender || !view.value || !view.value.alive || view.value.phase !== 'voting' || view.value.votedForId) return
  props.sender.discrete('vote', { targetId })
}

const roleBadge = computed(() => {
  if (!view.value?.role) return ''
  return view.value.role === 'spy' ? '臥底' : view.value.role === 'blank' ? '白板' : '平民'
})
</script>

<template>
  <div class="flex h-full w-full flex-col gap-3 overflow-y-auto bg-gradient-to-b from-[#16192f] via-[#1c1b36] to-[#0b1220] p-4 text-white">
    <div v-if="!view" class="grid flex-1 place-items-center text-lg font-bold text-white/70">正在派發底牌…</div>
    <template v-else>
      <div class="flex items-center justify-between text-xs font-black">
        <span class="rounded-full bg-white/15 px-3 py-1">第 {{ view.round }} 輪・{{ view.category }}</span>
        <span class="rounded-full px-3 py-1" :class="view.alive ? 'bg-emerald-500/25 text-emerald-200' : 'bg-rose-500/35 text-rose-200'">
          {{ view.alive ? '存活中' : '已出局' }}
        </span>
        <span v-if="view.phase !== 'finished'" class="rounded-full bg-amber-400/20 px-3 py-1 text-amber-200">{{ view.remainingSec }}s</span>
      </div>

      <!-- 防偷窺底牌卡 -->
      <button
        type="button"
        data-testid="spy-peek"
        class="flex min-h-[120px] flex-col items-center justify-center rounded-3xl border-2 px-4 py-5 text-center transition"
        :class="peek ? 'border-amber-300 bg-amber-400/15' : 'border-white/25 bg-white/10'"
        @click="peek = !peek"
      >
        <template v-if="peek">
          <div class="text-xs font-bold tracking-widest text-amber-200">你的秘密底牌（點一下蓋起）</div>
          <div class="mt-2 text-3xl font-black text-white">
            {{ view.isBlank ? '⬜ 你是白板（沒有詞）' : view.myWord }}
          </div>
          <div v-if="view.role" class="mt-1 rounded-full bg-white/15 px-3 py-0.5 text-xs font-bold">揭曉身分：{{ roleBadge }}</div>
        </template>
        <template v-else>
          <div class="text-2xl">🙈</div>
          <div class="mt-1 text-base font-black">點一下查看我的底牌</div>
          <div class="text-xs text-white/60">小心不要被旁邊的人看到！</div>
        </template>
      </button>

      <!-- 各階段操作區 -->
      <div v-if="view.phase === 'reveal_words'" class="flex flex-1 flex-col justify-center gap-3">
        <p class="text-center text-sm font-bold text-white/80">先偷看你的詞彙，記好後按下就緒！</p>
        <button
          type="button"
          data-testid="spy-ready"
          class="rounded-2xl bg-emerald-500 py-4 text-xl font-black text-slate-950 disabled:opacity-50"
          :disabled="disabled || view.ready"
          @click="markReady"
        >
          {{ view.ready ? '✅ 已準備好，等待大家…' : '✅ 我記住了！' }}
        </button>
      </div>

      <div v-else-if="view.phase === 'speaking'" class="flex flex-1 flex-col justify-center gap-3">
        <div v-if="!view.alive" class="rounded-2xl bg-white/10 p-4 text-center text-base font-bold text-white/75">
          💀 你已出局，請保持安靜觀戰
        </div>
        <template v-else-if="view.isMyTurn">
          <div class="rounded-2xl border border-amber-300/60 bg-amber-400/15 p-3 text-center">
            <div class="text-lg font-black text-amber-200">🎤 輪到你發言！</div>
            <div class="text-xs text-white/80">用一句話形容你的詞，別太明顯也別太離題</div>
          </div>
          <button
            type="button"
            data-testid="spy-done-speaking"
            class="rounded-2xl bg-amber-400 py-5 text-2xl font-black text-slate-950 active:scale-[0.98]"
            :disabled="disabled"
            @click="doneSpeaking"
          >
            ✅ 發言完畢
          </button>
        </template>
        <div v-else class="rounded-2xl bg-white/10 p-5 text-center">
          <div class="text-sm text-white/70">目前發言者</div>
          <div class="mt-1 text-2xl font-black text-cyan-200">🎤 {{ view.speakerName }}</div>
        </div>
      </div>

      <div v-else-if="view.phase === 'voting'" class="flex flex-1 flex-col gap-2">
        <div v-if="!view.alive" class="rounded-2xl bg-white/10 p-4 text-center font-bold text-white/75">
          💀 你已出局，等待存活者投票…
        </div>
        <template v-else>
          <div class="text-center text-base font-black text-rose-200">
            {{ view.votedForId ? '🗳️ 已完成匿名投票，等待開票…' : '🗳️ 請投票淘汰一位最可疑的人' }}
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <button
              v-for="c in view.candidates"
              :key="c.id"
              type="button"
              data-testid="spy-vote-btn"
              class="flex items-center justify-center gap-2 rounded-2xl border-2 px-3 py-4 text-base font-black transition active:scale-[0.98]"
              :class="view.votedForId === c.id ? 'border-rose-300 bg-rose-500/80' : 'border-white/20 bg-white/10'"
              :disabled="disabled || Boolean(view.votedForId)"
              @click="vote(c.id)"
            >
              <span class="h-3 w-3 shrink-0 rounded-full" :style="{ background: c.hex }"></span>
              <span class="truncate">{{ c.name }}</span>
            </button>
          </div>
        </template>
      </div>

      <div v-else-if="view.phase === 'vote_result'" class="grid flex-1 place-items-center rounded-2xl bg-white/10 p-4 text-center">
        <div>
          <div class="text-xl font-black">
            <template v-if="view.drawReason">{{ view.drawReason }}</template>
            <template v-else-if="view.lastVoteResult?.eliminatedId">本輪有人出局！請看大螢幕</template>
            <template v-else-if="view.lastVoteResult?.noVotes">沒有人投票！下一輪再沒有人投票，本局就以平手結束</template>
            <template v-else>平票！無人淘汰，即將進入下一輪</template>
          </div>
        </div>
      </div>

      <div v-else-if="view.phase === 'finished'" class="flex flex-1 flex-col justify-center gap-2 rounded-2xl bg-white/10 p-4 text-center">
        <div class="text-2xl font-black" :class="view.drawReason ? 'text-amber-200' : view.winner === 'civilian' ? 'text-emerald-300' : 'text-rose-300'">
          {{ view.drawReason ? `🤝 ${view.drawReason}` : view.winner === 'civilian' ? '🎉 平民陣營勝利！' : '🕵️ 臥底陣營勝利！' }}
        </div>
        <div class="text-sm font-bold text-white/85">平民詞：{{ view.civilianWord }} ／ 臥底詞：{{ view.spyWord }}</div>
        <div class="text-lg font-black text-amber-200">你的身分：{{ roleBadge }}（{{ view.score }} 分）</div>
      </div>
    </template>
  </div>
</template>
