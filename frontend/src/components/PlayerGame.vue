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
// 說明階段後端尚未建立 roster；在場玩家可以先準備體感，但不能送遊戲輸入。
const preparing = computed(() => round.value?.phase === 'instructions' && Boolean(room.me?.connected))
const motionGame = computed(() => ['shake', 'swing', 'tilt'].includes(game.value?.controller.type ?? ''))
const showController = computed(() => Boolean(game.value && round.value && ((preparing.value && motionGame.value) || (inRoster.value && ['instructions', 'countdown', 'playing', 'paused'].includes(round.value.phase)))))
const countdown = ref(0)

watch(
  () => round.value?.gameId,
  async (id, _, onCleanup) => {
    let current = true
    onCleanup(() => { current = false })
    game.value = null
    const def = id ? await loadGame(id).catch(() => null) : null
    if (current) game.value = def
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
    <div class="flex h-full flex-col">
      <div v-if="round?.phase === 'instructions'" class="shrink-0 bg-[#1b1340] px-4 py-3 text-center">
        <div class="text-sm text-party-300">請看大螢幕</div>
        <div class="text-2xl font-black" data-testid="player-game-title">{{ game?.thumbnail }} {{ meta?.name }}</div>
        <ol class="mt-2 max-h-[20dvh] space-y-1 overflow-y-auto text-sm text-white/80">
          <li v-for="(s, i) in game?.instructions ?? []" :key="i">{{ i + 1 }}. {{ s }}</li>
        </ol>
        <p v-if="motionGame && preparing" data-testid="motion-preparation" class="mt-2 rounded-xl bg-emerald-400/15 px-3 py-2 text-sm font-bold text-emerald-100">請先啟用體感，或選擇按鍵操作。倒數結束即可直接遊玩。</p>
      </div>
      <div class="min-h-0 flex-1">
        <!-- 同一款遊戲從說明到正式開始保留同一個控制器，避免再次要求權限。 -->
        <ControllerPanel
          v-if="showController && game && round"
          :key="round.gameId"
          :config="game.controller"
          :state="room.controllerState"
          :sender="sender"
          :disabled="!playing"
        />
      </div>
    </div>

    <div v-if="round && !inRoster && round.phase !== 'instructions'" class="absolute inset-0 grid place-items-center p-8 text-center text-xl">
      👀 這一款你先觀戰，下一款就能加入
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
