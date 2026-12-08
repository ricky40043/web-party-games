<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { gameName, loadGame } from '@/games/registry'
import { isBetaGame } from '@/catalog'
import { normalizeTimeScale } from '@/sdk/time-scale'
import { audioSettings } from '@/sdk/audio'
import { hostQuality, type QualityMode, type QualitySnapshot } from '@/sdk/three/quality'
import {
  hostArtStyle,
  getDetailedAvailability,
  getArtStyleLabel,
  type ArtStyle,
  type ArtStyleSnapshot,
} from '@/sdk/three/art-style'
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
const confirmFinishMatch = ref(false)
const exitParty = () => {
  confirmExit.value = false
  socket.leaveRoom()
}
const finishMatchNow = () => {
  confirmFinishMatch.value = false
  socket.sendOrWarn('FINISH_MATCH')
}
const showVolume = ref(false)
const showQuality = ref(false)
const qualitySnap = ref<QualitySnapshot>(hostQuality.getSnapshot())
const unsubQuality = hostQuality.subscribe((s) => { qualitySnap.value = s })
const artStyleSnap = ref<ArtStyleSnapshot>(hostArtStyle.getSnapshot())
const unsubArtStyle = hostArtStyle.subscribe((s) => { artStyleSnap.value = s })
const currentGameId = computed(() => round.value?.gameId ?? '')
const currentDetailedStatus = computed(() => getDetailedAvailability(currentGameId.value))
const activeArtPref = computed<ArtStyle>(() => {
  void artStyleSnap.value
  return hostArtStyle.resolvePreference(currentGameId.value)
})
const setGlobalArtStyle = (style: ArtStyle) => {
  hostArtStyle.setGlobalStyle(style)
}
const qualityOptions: { mode: QualityMode; label: string }[] = [
  { mode: 'auto', label: '自動' },
  { mode: 'low', label: '輕量' },
  { mode: 'medium', label: '標準' },
  { mode: 'high', label: '高畫質' },
  { mode: 'ultra', label: '極致' },
]
const setQualityMode = (m: QualityMode) => {
  hostQuality.setMode(m)
  showQuality.value = false
}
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
const timeScale = ref(1)
watch(() => round.value?.index, () => { timeScale.value = 1 })

let runtime: GameRuntime | null = null
let createSeq = 0
/** 已送出但還沒收到結算確認的結果；重連後重送（伺服器以 roundId 冪等） */
let pendingResult: { roundId: string; result: GameResult } | null = null

// e2e 測試與除錯用：讀延遲統計
;(window as any).__partyLatency = inputLatency

function destroyRuntime() {
  createSeq++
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
    const loadStart = performance.now()
    const def = await loadGame(r.gameId)
    if (seq !== createSeq || !stageEl.value) return
    const roundId = r.roundId
    const rt = new GameRuntime({
      game: def,
      roundId,
      practice: r.practice,
      timeScale: normalizeTimeScale(r.timeScale),
      players: room.roster(),
      stage: stageEl.value,
      sendToPlayers: (state, targets) => socket.send('HOST_TO_PLAYERS', { roundId, targets: targets ?? [], state }),
      onResult: (result) => submitResult(roundId, result),
    })
    runtime = rt
    try {
      await rt.init()
      // 偵測載入時間：若前端裝置載入超過 3.5 秒，Auto 模式下自動切換至輕量模式
      hostQuality.reportLoadDuration(performance.now() - loadStart)
    } catch (err) {
      console.error(err)
      ui.showError('遊戲載入失敗，請跳過這款')
      return
    }
    if (seq !== createSeq) return
  }
  syncPhase()
}

function syncPhase() {
  const r = round.value
  if (!runtime || !r) return
  if (r.phase === 'playing') {
    if (!runtime.isStarted) runtime.start()
    else runtime.resume()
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
  unsubQuality()
  unsubArtStyle()
  clearInterval(countdownTimer)
})

const begin = (practice: boolean) => socket.sendOrWarn('ROUND_BEGIN', { practice, timeScale: normalizeTimeScale(timeScale.value) })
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
  <div class="flex h-[100dvh] w-full flex-col overflow-hidden bg-black">
    <!-- 獨立於遊戲畫布上方的頂部工具列：永不與任何遊戲 HUD 文字重疊 -->
    <div
      class="relative z-30 flex h-12 shrink-0 items-center justify-between border-b border-white/10 bg-[#120d2a] px-3"
      data-testid="host-topbar"
    >
      <div v-if="round" class="flex items-center gap-2 truncate text-base font-black">
        <span>{{ round.index + 1 }}/{{ round.total }}・{{ gameName(round.gameId) }}</span>
        <span v-if="isBetaGame(round.gameId)" class="rounded bg-amber-400/20 px-1.5 py-0.5 text-xs text-amber-200">測試版</span>
        <span v-if="round.practice" class="rounded bg-party-400/20 px-1.5 py-0.5 text-xs text-party-300">試玩</span>
        <span v-if="inGame && normalizeTimeScale(round.timeScale) !== 1" data-testid="round-time-scale" class="text-xs text-party-300">時間 ×{{ normalizeTimeScale(round.timeScale) }}</span>
      </div>
      <div v-else />
      <div class="flex items-center gap-2">
        <div class="relative flex items-center gap-1 rounded-xl bg-white/10 px-2 py-1">
          <button data-testid="toggle-mute" class="px-1 py-0.5" :title="muted ? '取消靜音' : '靜音'" @click="toggleMute">
            {{ muted || volume === 0 ? '🔇' : volume < 50 ? '🔉' : '🔊' }}
          </button>
          <button class="px-1 py-0.5 text-xs text-white/80" title="音量設定" @click="showVolume = !showVolume">{{ muted ? '0%' : `${volume}%` }}</button>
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
        <button v-if="round?.phase === 'playing'" data-testid="pause" class="rounded-xl bg-white/10 px-2.5 py-1.5 text-sm hover:bg-white/20" @click="pause">⏸</button>
        <button
          v-if="inGame"
          data-testid="end-game"
          class="rounded-xl bg-amber-500/80 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
          :title="round?.practice ? '結束試玩' : '結束這款，進下一款'"
          @click="confirmEndGame = true"
        >
          ⏭ {{ round?.practice ? '結束試玩' : isLast ? '結束這款' : '下一款' }}
        </button>
        <button
          data-testid="finish-match"
          class="rounded-xl bg-emerald-500/85 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          title="提前結束本場派對，直接進入總頒獎典禮"
          @click="confirmFinishMatch = true"
        >
          🏆 提前頒獎
        </button>
        <div class="relative">
          <button
            data-testid="quality-toggle"
            class="rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white/90 hover:bg-white/20"
            :title="qualitySnap.autoReason ?? '切換美術風格與畫質'"
            @click="showQuality = !showQuality"
          >
            🎨 {{ getArtStyleLabel(activeArtPref) }} · {{ qualitySnap.mode === 'auto' ? `自動(${qualitySnap.profile.label})` : qualitySnap.profile.label }}
          </button>
          <div
            v-if="showQuality"
            data-testid="quality-menu"
            class="absolute right-0 top-10 z-50 w-60 rounded-2xl border border-white/15 bg-slate-900/95 p-2.5 shadow-2xl backdrop-blur-md"
          >
            <div class="mb-1.5 flex items-center justify-between px-2 text-xs text-white/60">
              <span>遊戲美術風格</span>
              <span
                class="rounded px-1.5 py-0.5 text-[10px] font-bold"
                :class="currentDetailedStatus === 'ready' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-white/60'"
              >
                {{ currentDetailedStatus === 'ready' ? '精細版就緒' : '精細版未完成' }}
              </span>
            </div>
            <div class="mb-2 grid grid-cols-2 gap-1.5">
              <button
                data-testid="art-style-classic"
                class="rounded-xl px-2.5 py-1.5 text-xs font-bold transition"
                :class="activeArtPref === 'classic' ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'"
                @click="setGlobalArtStyle('classic')"
              >
                Q 版（Classic）
              </button>
              <button
                data-testid="art-style-detailed"
                class="rounded-xl px-2.5 py-1.5 text-xs font-bold transition"
                :class="activeArtPref === 'detailed' ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'"
                @click="setGlobalArtStyle('detailed')"
              >
                精細版
              </button>
            </div>
            <p class="mb-2 px-1 text-[11px] leading-snug text-white/55">
              目前預設：{{ getArtStyleLabel(artStyleSnap.globalStyle) }}（於進入遊戲前或下回合生效）
            </p>
            <div class="my-1.5 border-t border-white/10" />
            <div class="mb-1.5 flex items-center justify-between px-2 text-xs text-white/60">
              <span>渲染畫質（獨立於風格）</span>
              <span class="font-mono text-emerald-300">{{ qualitySnap.fps }} FPS</span>
            </div>
            <button
              v-for="opt in qualityOptions"
              :key="opt.mode"
              :data-testid="`quality-${opt.mode}`"
              class="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-sm font-bold transition"
              :class="qualitySnap.mode === opt.mode ? 'bg-amber-400 text-slate-950' : 'text-white/85 hover:bg-white/10'"
              @click="setQualityMode(opt.mode)"
            >
              <span>{{ opt.label }}</span>
              <span v-if="qualitySnap.mode === opt.mode" class="text-xs">✓</span>
            </button>
            <p v-if="qualitySnap.autoReason" class="mt-1.5 rounded-lg bg-amber-500/15 px-2 py-1 text-[11px] leading-snug text-amber-200">
              {{ qualitySnap.autoReason }}
            </p>
          </div>
        </div>
        <button class="rounded-xl bg-white/10 px-2.5 py-1.5 text-sm hover:bg-white/20" title="延遲" @click="showLatency = !showLatency">📶</button>
        <button class="rounded-xl bg-white/10 px-2.5 py-1.5 text-sm hover:bg-white/20" title="全螢幕" @click="fullscreen">⛶</button>
        <button data-testid="host-exit" class="rounded-xl bg-rose-500/75 px-3 py-1.5 text-xs font-bold hover:bg-rose-500" title="解散房間" @click="confirmExit = true">🚪 離開</button>
      </div>
    </div>

    <!-- 16:9 舞台，等比縮放於頂欄下方剩餘空間，完全不被工具列遮擋 -->
    <div class="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
    <div class="relative overflow-hidden bg-[#1b1340]" style="width: min(100vw, calc((100dvh - 3rem) * 16 / 9)); aspect-ratio: 16 / 9" data-testid="stage">
      <div ref="stageEl" class="absolute inset-0" data-testid="game-layer" />
      <LatencyPanel v-if="showLatency" class="absolute bottom-3 left-3" />

      <InstructionsPanel
        v-if="round?.phase === 'instructions'"
        :round="round"
        :game="game"
        :intro="room.settings?.intro ?? true"
        :practice-default="room.settings?.practice ?? true"
        v-model:time-scale="timeScale"
        :players="room.roster()"
        @begin="begin"
        @skip="skip"
      >
        <template v-if="practiceResult" #practice>
          <RoundResults compact :result="practiceResult" :unit="game?.scoring.unit" />
        </template>
      </InstructionsPanel>

      <div v-if="round?.phase === 'countdown'" class="absolute inset-0 grid place-items-center bg-black/30" data-testid="countdown">
        <div :key="countdown" class="animate-pop-in text-[22vmin] font-black text-party-300 drop-shadow-2xl">{{ countdown > 0 ? countdown : 'GO!' }}</div>
      </div>

      <div v-if="round?.phase === 'paused'" class="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-black/70" data-testid="paused">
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
    </div>

    <ConfirmDialog
      :open="confirmFinishMatch"
      icon="🏆"
      title="要提前結束這場派對並進入總頒獎嗎？"
      message="會直接結算目前累計分數並進入總頒獎典禮（玩家會留在房間裡，頒獎後可返回遊戲大廳重選遊戲）。"
      confirm-text="進入總頒獎 🏆"
      cancel-text="繼續玩"
      @confirm="finishMatchNow"
      @cancel="confirmFinishMatch = false"
    />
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
