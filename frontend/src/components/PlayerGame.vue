<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { catalogById } from '@/catalog'
import ControllerPanel from '@/controllers/ControllerPanel.vue'
import { loadGame } from '@/games/registry'
import { serverClock } from '@/sdk/clock'
import { InputSender } from '@/sdk/input'
import type { ResolvedGame } from '@/sdk/types'
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import StandingsTable from './StandingsTable.vue'

const room = useRoomStore()
const socket = useSocketStore()
const round = computed(() => room.round)
const game = shallowRef<ResolvedGame | null>(null)
const sender = shallowRef<InputSender | null>(null)
const inRoster = computed(() => Boolean(round.value?.roster?.includes(room.playerId)))
const canPrepareRhythm = computed(() => round.value?.phase === 'instructions'
  && Boolean(game.value?.controller.voyageRoll || game.value?.controller.laundryRing || game.value?.controller.swingDirection === 'forward'))
const countdown = ref(0)

watch(
  () => round.value?.gameId,
  async (id, _, onCleanup) => {
    game.value = null
    if (!id) return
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

    <div v-if="round && !inRoster && round.phase !== 'instructions'" class="absolute inset-0 grid place-items-center p-8 text-center text-xl">
      👀 這一款你先觀戰，下一款就能加入
    </div>

    <div v-if="round?.phase === 'instructions'" class="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-[#1b1340] via-[#1b1340]/90 to-transparent p-4 pb-10 text-center">
      <div class="text-sm text-party-300">請看大螢幕</div>
      <div class="text-2xl font-black" data-testid="player-game-title">{{ game?.thumbnail }} {{ meta?.name }} <span v-if="meta?.implementationStatus === 'in-progress'" class="text-sm text-amber-200">測試版</span></div>
      <ol class="mt-2 space-y-1 text-sm text-white/80">
        <li v-for="(s, i) in game?.instructions ?? []" :key="i">{{ i + 1 }}. {{ s }}</li>
      </ol>
    </div>

    <div v-if="round?.phase === 'countdown'" class="absolute inset-0 grid place-items-center bg-black/40">
      <div :key="countdown" class="animate-pop-in text-[40vmin] font-black text-party-300">{{ countdown > 0 ? countdown : 'GO' }}</div>
    </div>

    <div v-if="round?.phase === 'paused'" class="absolute inset-0 grid place-items-center bg-black/70 text-3xl font-black">⏸ 暫停中</div>

    <div v-if="round?.phase === 'settled'" class="absolute inset-0 flex flex-col gap-4 overflow-y-auto bg-[#1b1340] p-4" data-testid="player-result">
      <div v-if="myEntry" class="card text-center">
        <div class="text-lg text-white/70">這一款你是</div>
        <div class="text-6xl font-black text-party-300">第 {{ myEntry.rank }} 名</div>
        <div class="mt-1 text-2xl font-black">+{{ myEntry.points }} 分</div>
      </div>
      <StandingsTable compact :highlight="room.playerId" />
    </div>

    <div v-if="round?.phase === 'aborted'" class="absolute inset-0 grid place-items-center bg-[#1b1340] p-8 text-center text-2xl font-black">
      這一款作廢、不計分<br />等主持人換下一款…
    </div>
  </div>
</template>
