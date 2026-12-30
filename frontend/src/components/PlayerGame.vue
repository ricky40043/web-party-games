<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { catalogById } from '@/catalog'
import ControllerPanel from '@/controllers/ControllerPanel.vue'
import { preloadPhoneControllers } from '@/controllers/async-phone-controllers'
import { loadGame } from '@/games/registry'
import { serverClock } from '@/sdk/clock'
import { instructionsFor } from '@/sdk/instructions'
import { InputSender } from '@/sdk/input'
import type { ResolvedGame } from '@/sdk/types'
import { useRoomStore } from '@/stores/room'
import { entryTiming, waitingText } from '@/utils/lateJoin'
import { useSocketStore } from '@/stores/socket'
import StandingsTable from './StandingsTable.vue'

const room = useRoomStore()
const socket = useSocketStore()
const round = computed(() => room.round)
const game = shallowRef<ResolvedGame | null>(null)
// 說明階段房主仍可改設定。開始後若快照省略 options，代表全部採目錄預設。
const instructions = computed(() => {
  const r = round.value
  const def = game.value
  if (!r || !def || def.gameId !== r.gameId) return []
  if (r.phase === 'instructions') return instructionsFor(def)
  // 倒數、暫停與觀戰只補充本局設定相關的句子，操作時不覆蓋控制器。
  return instructionsFor(def, r.options ?? {}, r.roster?.length).filter((line, i) => line !== def.instructions[i])
})
const sender = shallowRef<InputSender | null>(null)
const inRoster = computed(() => Boolean(round.value?.roster?.includes(room.playerId)))
/** 不在這回合名單裡的人：說清楚什麼時候能上場 */
const waiting = computed(() => (round.value && !inRoster.value ? waitingText[entryTiming(room.status, round.value)] : null))
const canPrepareRhythm = computed(() => round.value?.phase === 'instructions'
  && Boolean(game.value?.controller.voyageRoll || game.value?.controller.laundryRing || game.value?.controller.swingDirection === 'forward'))
const isLast = computed(() => (round.value ? round.value.index + 1 >= round.value.total : false))
const countdown = ref(0)

watch(
  () => round.value?.gameId,
  async (id, _, onCleanup) => {
    game.value = null
    if (!id) return
    void preloadPhoneControllers([id])
    let current = true
    onCleanup(() => { current = false })
    const loaded = await loadGame(id).catch(() => null)
    if (current) game.value = loaded
  },
  { immediate: true },
)

// 每個回合一個 InputSender（序號從 1 開始）；回合結束就停掉，不會有殘留的連續輸入
watch(
  () => [round.value?.roundId, inRoster.value] as const,
  ([rid, ok]) => {
    sender.value?.stop()
    sender.value = rid && ok && round.value ? new InputSender(round.value.gameId, rid, (t, d) => socket.send(t, d)) : null
  },
  { immediate: true },
)

const playing = computed(() => round.value?.phase === 'playing' && inRoster.value)
watch(playing, (p) => {
  if (!p) sender.value?.stop()
})

const myEntry = computed(() => room.lastResult?.entries.find((e) => e.playerId === room.playerId))
const meta = computed(() => (round.value ? catalogById[round.value.gameId] : null))

let t: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  t = setInterval(() => {
    const r = round.value
    countdown.value = r?.phase === 'countdown' && r.startsAt ? Math.ceil((r.startsAt - serverClock.now()) / 1000) : 0
  }, 100)
})
onBeforeUnmount(() => {
  clearInterval(t)
  sender.value?.stop()
})
</script>

<template>
  <div class="relative h-full">
    <!-- 同一款遊戲期間保留同一個控制器實例（例如體感權限在說明階段就能先開） -->
    <ControllerPanel
      v-if="game && round && (inRoster || canPrepareRhythm) && ['instructions', 'countdown', 'playing', 'paused'].includes(round.phase)"
      :key="round.gameId"
      :config="game.controller"
      :state="room.controllerState"
      :sender="sender"
      :disabled="!playing || ((game.controller.swipeRepeatMs !== undefined || game.controller.type === 'swing') && !socket.isConnected)"
    />

    <div v-if="waiting && round && ['countdown', 'playing', 'paused'].includes(round.phase)" class="absolute inset-0 grid place-items-center p-8 text-center" data-testid="spectating">
      <div>
        <p class="text-2xl font-black">{{ waiting.title }}</p>
        <p class="mt-2 text-lg text-white/80">{{ waiting.detail }}</p>
        <p v-if="instructions.length" data-testid="player-instructions" class="mt-3 text-sm">{{ instructions.join(' ') }}</p>
        <p v-if="round.phase === 'paused'" class="mt-4 text-white/60">⏸ 遊戲暫停中</p>
      </div>
    </div>

    <div v-if="round?.phase === 'instructions'" class="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-[#1b1340] via-[#1b1340]/90 to-transparent p-4 pb-10 text-center">
      <div class="text-sm text-party-300">請看大螢幕</div>
      <div class="text-2xl font-black" data-testid="player-game-title">{{ game?.thumbnail }} {{ meta?.name }} <span v-if="meta?.implementationStatus === 'in-progress'" class="text-sm text-amber-200">測試版</span></div>
      <ol data-testid="player-instructions" class="mt-2 space-y-1 text-sm text-white/80">
        <li v-for="(s, i) in instructions" :key="i">{{ i + 1 }}. {{ s }}</li>
      </ol>
    </div>

    <div
      v-if="inRoster && (round?.phase === 'countdown' || round?.phase === 'paused')"
      class="absolute inset-0 flex flex-col items-center justify-center gap-2 px-4 text-center"
      :class="round.phase === 'paused' ? 'bg-black/70' : 'bg-black/40'"
    >
      <div v-if="round.phase === 'paused'" class="text-3xl font-black">⏸ 暫停中</div>
      <div v-else :key="countdown" class="animate-pop-in text-[40vmin] font-black text-party-300">{{ countdown > 0 ? countdown : 'GO' }}</div>
      <p v-if="instructions.length" data-testid="player-instructions" class="rounded-lg bg-black/75 px-3 py-2 text-sm">{{ instructions.join(' ') }}</p>
    </div>

    <div v-if="round?.phase === 'settled'" class="absolute inset-0 flex flex-col gap-4 overflow-y-auto bg-[#1b1340] p-4" data-testid="player-result">
      <div v-if="myEntry" class="card text-center">
        <div class="text-lg text-white/70">這一款你是</div>
        <div class="text-6xl font-black text-party-300">第 {{ myEntry.rank }} 名</div>
        <div class="mt-1 text-2xl font-black">+{{ myEntry.points }} 分</div>
      </div>
      <div v-else-if="waiting" class="card text-center" data-testid="late-result-note">
        <p class="text-xl font-black">{{ isLast ? '這場已經是最後一款' : '你已加入，下一款就上場！' }}</p>
        <p v-if="isLast" class="mt-1 text-white/80">頒獎後等主持人回大廳，就能一起玩下一場</p>
      </div>
      <StandingsTable compact :highlight="room.playerId" />
    </div>

    <div v-if="round?.phase === 'aborted'" class="absolute inset-0 grid place-items-center bg-[#1b1340] p-8 text-center text-2xl font-black">
      <p>這一款作廢、不計分<br />{{ !isLast ? '等主持人換下一款…' : waiting ? '這場沒有下一款了，回大廳後就能一起玩' : '等主持人公布總排名…' }}</p>
    </div>
  </div>
</template>
