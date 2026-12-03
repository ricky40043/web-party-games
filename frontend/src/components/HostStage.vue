<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { gameName, loadGame } from '@/games/registry'
import { DEFAULT_ANSWER_SECONDS } from '@/games/047-stroop-color/logic'
import { audioSettings } from '@/sdk/audio'
import { serverClock } from '@/sdk/clock'
import { inputLatency } from '@/sdk/latency'
import { GameRuntime } from '@/sdk/runtime'
import type { GameResult, ResolvedGame } from '@/sdk/types'
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import { useUIStore } from '@/stores/ui'
import { on } from '@/utils/bus'
import ConfirmDialog from './ConfirmDialog.vue'
import InstructionsPanel from './InstructionsPanel.vue'
import LatencyPanel from './LatencyPanel.vue'
import RoundResults from './RoundResults.vue'
import StandingsTable from './StandingsTable.vue'

const room = useRoomStore()
const socket = useSocketStore()
const ui = useUIStore()
const round = computed(() => room.round)
const stageEl = ref<HTMLElement | null>(null)
const game = shallowRef<ResolvedGame | null>(null)
const showLatency = ref(false)
const confirmExit = ref(false)
const confirmEndGame = ref(false)
const exitParty = () => {
  confirmExit.value = false
  socket.leaveRoom()
}
const showVolume = ref(false)
const volume = ref(Math.round(audioSettings.volume * 100))
const muted = ref(audioSettings.muted)
const unsubAudio = audioSettings.subscribe(() => {
  volume.value = Math.round(audioSettings.volume * 100)
  muted.value = audioSettings.muted
})
const onVolumeInput = (e: Event) => audioSettings.setVolume(Number((e.target as HTMLInputElement).value) / 100)
const toggleMute = () => audioSettings.toggleMute()
const countdown = ref(0)
let lastCountdownSpoken = -1
const practiceResult = ref<any>(null)
const stroopAnswerSeconds = ref<number>(DEFAULT_ANSWER_SECONDS)

let runtime: GameRuntime | null = null
let createSeq = 0
const renderFailure = ref('')
/** 已送出但還沒收到結算確認的結果；重連後重送（伺服器以 roundId 冪等） */
let pendingResult: { roundId: string; result: GameResult } | null = null

// e2e 測試與除錯用：讀延遲統計
;(window as any).__partyLatency = inputLatency

function destroyRuntime() {
  createSeq++
  renderFailure.value = ''
  runtime?.destroy()
  runtime = null
}

async function ensureRuntime() {
  const r = round.value
  const active = r && r.roundId && (r.phase === 'countdown' || r.phase === 'playing' || r.phase === 'paused')
  if (!active) {
    destroyRuntime()
    return
  }
  if (runtime && runtime.roundId !== r.roundId) destroyRuntime()
  if (!runtime) {
    const seq = ++createSeq
    const def = await loadGame(r.gameId)
    if (seq !== createSeq || !stageEl.value) return
    const roundId = r.roundId
    const rt = new GameRuntime({
      game: def,
      roundId,
      practice: r.practice,
      options: r.gameId === '047-stroop-color' ? { answerSeconds: stroopAnswerSeconds.value } : undefined,
      players: room.roster(),
      stage: stageEl.value,
      sendToPlayers: (state, targets) => socket.send('HOST_TO_PLAYERS', { roundId, targets: targets ?? [], state }),
      onResult: (result) => submitResult(roundId, result),
      onError: (message) => {
        if (seq !== createSeq) return
        renderFailure.value = message
        socket.send('ROUND_PAUSE', { roundId })
      },
    })
    runtime = rt
    try {
      await rt.init()
    } catch (err) {
      console.error(err)
      renderFailure.value = '遊戲載入失敗，請重新開始這款或跳過'
      socket.send('ROUND_PAUSE', { roundId })
      return
    }
    if (seq !== createSeq) return
  }
  syncPhase()
}

function syncPhase() {
  const r = round.value
  if (!runtime || !r || renderFailure.value) return
  if (r.phase === 'playing') {
    runtime.resume()
    if (!runtime.isStarted) runtime.start()
  } else if (r.phase === 'countdown') {
    runtime.resume()
  } else if (r.phase === 'paused') {
    runtime.pause()
  }
}

function submitResult(roundId: string, result: GameResult) {
  pendingResult = { roundId, result }
  socket.send('ROUND_RESULT', { roundId, ...result })
}

watch(() => [round.value?.roundId, round.value?.phase], ensureRuntime)
watch(
  () => socket.isConnected,
  (ok) => {
    if (ok && pendingResult && round.value?.roundId === pendingResult.roundId) {
      socket.send('ROUND_RESULT', { roundId: pendingResult.roundId, ...pendingResult.result })
    }
  },
)

// 每款的定義（說明文字、控制器）在說明階段就先載入
watch(
  () => round.value?.gameId,
  async (id) => {
    game.value = id ? await loadGame(id).catch(() => null) : null
  },
  { immediate: true },
)

let countdownTimer: ReturnType<typeof setInterval> | undefined
function tickCountdown() {
  const r = round.value
  const nextVal = r?.phase === 'countdown' && r.startsAt ? Math.ceil((r.startsAt - serverClock.now()) / 1000) : 0
  if (r?.phase === 'countdown' && nextVal !== lastCountdownSpoken) {
    lastCountdownSpoken = nextVal
    if (nextVal > 0 && nextVal <= 3) runtime?.ctx.audio.countdown(nextVal)
    else if (nextVal === 0) runtime?.ctx.audio.go()
  } else if (r?.phase !== 'countdown') {
    lastCountdownSpoken = -1
  }
  countdown.value = nextVal
}

const offs: (() => void)[] = []
onMounted(() => {
  socket.setInputHandler((input) => runtime?.input(input))
  socket.setLiveRoundProvider(() => (runtime && runtime.isStarted ? runtime.roundId : ''))
  offs.push(on('playerConnection', (d: { playerId: string; connected: boolean }) => runtime?.playerConnection(d.playerId, d.connected)))
  offs.push(
    on('room', ({ type, data }: { type: string; data: any }) => {
      if (type === 'ROUND_SETTLED') {
        if (pendingResult?.roundId === data.result?.roundId) pendingResult = null
        if (data.result?.practice) practiceResult.value = data.result
      }
      if (type === 'ROUND_COUNTDOWN' || type === 'ROUND_NEXT') practiceResult.value = null
      if (type === 'ROUND_ABORTED' && data.reason === 'timeout') ui.showWarning('這款超過時間沒有結果，已作廢不計分')
    }),
  )
  countdownTimer = setInterval(tickCountdown, 100)
  ensureRuntime()
})
onBeforeUnmount(() => {
  destroyRuntime()
  socket.setInputHandler(null)
  socket.setLiveRoundProvider(null)
  offs.forEach((f) => f())
  unsubAudio()
  clearInterval(countdownTimer)
})

const begin = (practice: boolean) => socket.sendOrWarn('ROUND_BEGIN', { practice })
const skip = () => socket.sendOrWarn('ROUND_ABORT', { roundId: round.value?.roundId ?? '' })
const restart = () => socket.sendOrWarn('ROUND_ABORT', { roundId: round.value?.roundId ?? '', restart: true })
const next = () => socket.sendOrWarn('NEXT_ROUND')
/** 遊戲進行中提前結束這一款：不計分，直接進下一款（試玩則回到說明） */
const endGameNow = () => {
  confirmEndGame.value = false
  socket.sendOrWarn('ROUND_ABORT', { roundId: round.value?.roundId ?? '', next: true })
}
const inGame = computed(() => ['countdown', 'playing', 'paused'].includes(round.value?.phase ?? ''))
const pause = () => socket.sendOrWarn('ROUND_PAUSE', { roundId: round.value?.roundId })
const resume = () => socket.sendOrWarn('ROUND_RESUME', { roundId: round.value?.roundId })
const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())

const abortText: Record<string, string> = {
  host: '主持人跳過了這款',
  timeout: '超過時間沒有結果，這款作廢',
  host_lost: '主畫面斷線太久，這款作廢',
  pause_too_long: '暫停太久，這款作廢',
}
const isLast = computed(() => (round.value ? round.value.index + 1 >= round.value.total : false))
</script>

<template>
  <div class="flex h-[100dvh] w-full items-center justify-center overflow-hidden bg-black">
    <!-- 16:9 舞台，等比縮放 -->
    <div class="relative overflow-hidden bg-[#1b1340]" style="width: min(100vw, calc(100dvh * 16 / 9)); aspect-ratio: 16 / 9" data-testid="stage">
      <div ref="stageEl" class="absolute inset-0" data-testid="game-layer" />

      <!-- 頂部資訊列 -->
      <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3" data-testid="host-topbar">
        <div v-if="round" class="pointer-events-auto rounded-2xl bg-black/40 px-4 py-2 text-lg font-black">
          {{ round.index + 1 }}/{{ round.total }}・{{ gameName(round.gameId) }}<span v-if="round.practice" class="ml-2 text-party-300">試玩</span>
        </div>
        <div class="pointer-events-auto flex items-center gap-2">
          <div class="relative flex items-center gap-1 rounded-xl bg-black/40 px-2 py-1">
            <button data-testid="toggle-mute" class="px-1 py-1" :title="muted ? '取消靜音' : '靜音'" @click="toggleMute">
              {{ muted || volume === 0 ? '🔇' : volume < 50 ? '🔉' : '🔊' }}
            </button>
            <button class="px-1 py-1 text-xs text-white/80" title="音量設定" @click="showVolume = !showVolume">{{ muted ? '0%' : `${volume}%` }}</button>
            <input
              v-if="showVolume"
              data-testid="volume-slider"
              type="range"
              min="0"
              max="100"
              :value="muted ? 0 : volume"
              class="w-24 accent-amber-400"
              @input="onVolumeInput"
            />
          </div>
          <button v-if="round?.phase === 'playing'" data-testid="pause" class="rounded-xl bg-black/40 px-3 py-2" @click="pause">⏸</button>
          <button
            v-if="inGame"
            data-testid="end-game"
            class="rounded-xl bg-amber-500/70 px-3 py-2 text-sm font-bold"
            :title="round?.practice ? '結束試玩' : '結束這款，進下一款'"
            @click="confirmEndGame = true"
          >
            ⏭ {{ round?.practice ? '結束試玩' : isLast ? '結束這款' : '下一款' }}
          </button>
          <button class="rounded-xl bg-black/40 px-3 py-2" title="延遲" @click="showLatency = !showLatency">📶</button>
          <button class="rounded-xl bg-black/40 px-3 py-2" title="全螢幕" @click="fullscreen">⛶</button>
          <button data-testid="host-exit" class="rounded-xl bg-rose-500/60 px-3 py-2 text-sm font-bold" title="結束派對" @click="confirmExit = true">🚪 結束</button>
        </div>
      </div>
      <LatencyPanel v-if="showLatency" class="absolute bottom-3 left-3" />

      <InstructionsPanel
        v-if="round?.phase === 'instructions'"
        :round="round"
        :game="game"
        :intro="room.settings?.intro ?? true"
        :practice-default="room.settings?.practice ?? true"
        v-model:answer-seconds="stroopAnswerSeconds"
        :players="room.roster()"
        @begin="begin"
        @skip="skip"
      />
      <div v-if="round?.phase === 'instructions' && practiceResult" class="absolute bottom-4 right-4 w-[30%] rounded-2xl bg-black/60 p-3 text-sm">
        <RoundResults :result="practiceResult" :unit="game?.scoring.unit" />
      </div>

      <div v-if="round?.phase === 'countdown'" class="absolute inset-0 grid place-items-center bg-black/30" data-testid="countdown">
        <div :key="countdown" class="animate-pop-in text-[22vmin] font-black text-party-300 drop-shadow-2xl">{{ countdown > 0 ? countdown : 'GO!' }}</div>
      </div>

      <div v-if="renderFailure && inGame" class="absolute inset-0 z-20 flex flex-col items-center justify-center gap-6 bg-black/90" data-testid="game-render-failure">
        <div class="text-4xl font-black text-rose-300">{{ renderFailure }}</div>
        <div class="flex gap-4">
          <button class="btn-primary px-8 py-4 text-xl" @click="restart">重新開始這款</button>
          <button class="btn-ghost px-8 py-4 text-xl" @click="confirmEndGame = true">跳過這款</button>
        </div>
      </div>
      <div v-else-if="round?.phase === 'paused'" class="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-black/70" data-testid="paused">
        <div class="text-6xl font-black">⏸ 暫停中</div>
        <p v-if="round.pauseReason === 'host_disconnected'" class="text-xl">主畫面剛才斷線了</p>
        <div class="flex gap-4">
          <button data-testid="resume" class="btn-primary px-10 py-4 text-2xl" @click="resume">繼續</button>
          <button class="btn-ghost px-6 py-4 text-xl" @click="restart">重新開始這款</button>
          <button class="btn-ghost px-6 py-4 text-xl" @click="confirmEndGame = true">{{ round.practice ? '結束試玩' : '結束這款，下一款 ⏭' }}</button>
        </div>
      </div>

      <div v-if="round?.phase === 'settled' && room.lastResult" class="absolute inset-0 grid grid-cols-[1.4fr_1fr] gap-[3%] bg-[#1b1340]/95 p-[3%]">
        <RoundResults :result="room.lastResult" :unit="game?.scoring.unit" />
        <div class="flex flex-col gap-4">
          <h2 class="text-3xl font-black">🏆 累計排行</h2>
          <StandingsTable compact class="min-h-0 flex-1 overflow-y-auto" />
          <button data-testid="next-round" class="btn-primary py-4 text-2xl" @click="next">{{ isLast ? '看總排名 🏆' : '下一款 ▶' }}</button>
        </div>
      </div>

      <div v-if="round?.phase === 'aborted'" class="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-[#1b1340]/95">
        <div class="text-5xl font-black">😶 {{ abortText[round.abortReason ?? 'host'] ?? '這款作廢' }}</div>
        <p class="text-xl text-white/70">這一款不計分</p>
        <button data-testid="next-round" class="btn-primary px-10 py-4 text-2xl" @click="next">{{ isLast ? '看總排名 🏆' : '下一款 ▶' }}</button>
      </div>
    </div>

    <ConfirmDialog
      :open="confirmEndGame"
      icon="⏭"
      :title="round?.practice ? '要結束試玩嗎？' : isLast ? '要結束這款並看總排名嗎？' : '要結束這款、直接進下一款嗎？'"
      :message="round?.practice ? '會回到這款的玩法說明，可以再試玩或正式開始。' : '這一款不計分，大家的累計分數不變。玩家不會離開房間。'"
      :confirm-text="round?.practice ? '結束試玩' : isLast ? '結束，看總排名' : '結束，下一款'"
      cancel-text="繼續玩"
      @confirm="endGameNow"
      @cancel="confirmEndGame = false"
    />
    <ConfirmDialog
      :open="confirmExit"
      icon="🚪"
      title="要結束這場派對嗎？"
      message="房間會關閉，所有玩家都會被請回首頁，目前的比賽與分數不會保留。"
      confirm-text="結束派對"
      cancel-text="繼續玩"
      danger
      @confirm="exitParty"
      @cancel="confirmExit = false"
    />
  </div>
</template>
