<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { gameName, loadGame } from '@/games/registry'
import { formatSeconds, normalizeTimeScale, realSeconds } from '@/sdk/time-scale'
import { catalogById, optionDefault } from '@/catalog'
import { DEFAULT_ANSWER_SECONDS } from '@/games/047-stroop-color/logic'
import { audioSettings } from '@/sdk/audio'
import { musicTrackLabel, sortMusicTrackValues } from '@/sdk/custom-tracks'
import { hostQuality, type QualityMode, type QualitySnapshot, type QualityTier } from '@/sdk/three/quality'
import {
  hostArtStyle,
  getDetailedAvailability,
  type ArtStyle,
  type ArtStyleSnapshot,
} from '@/sdk/three/art-style'
import { preloadGameAssets } from '@/sdk/three/preload'
import { motionQuality, MOTION_QUALITY_LABEL, type MotionQuality } from '@/animations/quality'
import { serverClock } from '@/sdk/clock'
import { inputLatency } from '@/sdk/latency'
import { GameRuntime } from '@/sdk/runtime'
import type { GameResult, ResolvedGame } from '@/sdk/types'
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import { useUIStore } from '@/stores/ui'
import { on } from '@/utils/bus'
import ConfirmDialog from './ConfirmDialog.vue'
import HostSettings from './HostSettings.vue'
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
  showSettings.value = false
  socket.leaveRoom()
}
const finishMatchNow = () => {
  confirmFinishMatch.value = false
  showSettings.value = false
  socket.sendOrWarn('FINISH_MATCH')
}
const showSettings = ref(false)
const qualitySnap = ref<QualitySnapshot>(hostQuality.getSnapshot())
const unsubQuality = hostQuality.subscribe((s) => { qualitySnap.value = s })
const motionOptions: MotionQuality[] = ['legacy', 'standard', 'enhanced']
const motionSnap = ref<MotionQuality>(motionQuality.get())
const unsubMotion = motionQuality.subscribe(q => { motionSnap.value = q })
const setMotion = (q: MotionQuality) => motionQuality.set(q)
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
const gameOptions = ref<Record<string, number>>({})
const roundMeta = computed(() => catalogById[currentGameId.value])
const scaledDuration = computed(() => formatSeconds(realSeconds(roundMeta.value?.duration ?? 0, timeScale.value)))
/** 開局名單只收連線中的人，依人數的預設值也照這個數 */
const connectedCount = computed(() => room.players.filter((p) => p.connected).length)
const answerSeconds = computed(() => gameOptions.value.answerSeconds ?? DEFAULT_ANSWER_SECONDS)
function setTimeScale(event: Event) {
  timeScale.value = normalizeTimeScale(Number((event.target as HTMLInputElement).value))
}
function setRoundArtStyle(style: ArtStyle) {
  hostArtStyle.setGameOverride(currentGameId.value, style)
}
const practiceCalibrated = new Set<string>()
watch([() => room.match?.matchId, () => round.value?.index], () => {
  practiceCalibrated.clear()
  timeScale.value = 1
  gameOptions.value = {}
  showSettings.value = false
})
watch(() => round.value?.phase, () => { showSettings.value = false })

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
      practiceCalibrated,
      timeScale: normalizeTimeScale(r.timeScale),
      options: r.options,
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
/** 接回房主身分後才補送；連線剛打開時伺服器還不認得這條連線，會直接拒收 */
function onHostRejoined() {
  if (runtime && runtime.roundId === round.value?.roundId) runtime.resyncPhones()
  if (pendingResult && round.value?.roundId === pendingResult.roundId) {
    socket.send('ROUND_RESULT', { roundId: pendingResult.roundId, ...pendingResult.result })
  }
}

// 每款的定義（說明文字、控制器）在說明階段就先載入
watch(
  () => round.value?.gameId,
  async (id) => {
    game.value = id ? await loadGame(id).catch(() => null) : null
  },
  { immediate: true },
)

// 說明畫面還在時就依目前畫質先下載地面、天空和佈景；
// 同回合進倒數／進行中時僅停止派發新項目並讓傳輸中請求完成，換款／切畫質／風格／離場／卸載則硬中止。
interface ActivePreload {
  matchId: string
  roundIndex: number
  roundId: string
  gameId: string
  tier: QualityTier
  abort: AbortController
  stopDispatch: AbortController
}

let activePreload: ActivePreload | null = null
const abortPreload = () => {
  activePreload?.abort.abort()
  activePreload = null
}
const stopPreloadDispatch = () => {
  activePreload?.stopDispatch.abort()
}

const preloadWatchKey = computed(() => {
  const r = round.value
  void artStyleSnap.value
  const matchId = room.match?.matchId ?? ''
  const roundIndex = r?.index ?? -1
  const roundId = r?.roundId ?? ''
  const gameId = r?.gameId ?? ''
  const phase = r?.phase ?? ''
  const style = gameId ? hostArtStyle.resolveEffective(gameId) : 'classic'
  const tier = qualitySnap.value.activeTier
  return `${matchId}|${roundIndex}|${roundId}|${gameId}|${phase}|${style}|${tier}`
})

watch(
  preloadWatchKey,
  () => {
    const r = round.value
    void artStyleSnap.value
    const matchId = room.match?.matchId ?? ''
    const roundIndex = r?.index ?? -1
    const roundId = r?.roundId ?? ''
    const gameId = r?.gameId ?? ''
    const phase = r?.phase ?? null
    const style = gameId ? hostArtStyle.resolveEffective(gameId) : 'classic'
    const tier = qualitySnap.value.activeTier

    if (!r || !gameId) {
      abortPreload()
      return
    }

    if (phase === 'instructions') {
      if (style !== 'detailed') {
        abortPreload()
        return
      }
      const sameActiveInstructions =
        activePreload !== null &&
        !activePreload.abort.signal.aborted &&
        !activePreload.stopDispatch.signal.aborted &&
        activePreload.matchId === matchId &&
        activePreload.roundIndex === roundIndex &&
        activePreload.gameId === gameId &&
        activePreload.tier === tier &&
        (!activePreload.roundId || !roundId || activePreload.roundId === roundId)
      if (sameActiveInstructions) return

      abortPreload()
      const abort = new AbortController()
      const stopDispatch = new AbortController()
      activePreload = { matchId, roundIndex, roundId, gameId, tier, abort, stopDispatch }
      void preloadGameAssets(gameId, {
        signal: abort.signal,
        stopDispatchSignal: stopDispatch.signal,
        tier,
      })
      return
    }

    if (phase === 'countdown' || phase === 'playing' || phase === 'paused') {
      const sameRoundInFlight =
        activePreload !== null &&
        activePreload.matchId === matchId &&
        activePreload.roundIndex === roundIndex &&
        activePreload.gameId === gameId &&
        (!activePreload.roundId || !roundId || activePreload.roundId === roundId)
      if (sameRoundInFlight) {
        if (!activePreload!.roundId && roundId) activePreload!.roundId = roundId
        stopPreloadDispatch()
        return
      }
      abortPreload()
      return
    }

    // settled / aborted 或其他離場狀態一律硬中止
    abortPreload()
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
  offs.push(on('hostRejoined', onHostRejoined))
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
  abortPreload()
  destroyRuntime()
  socket.setInputHandler(null)
  socket.setLiveRoundProvider(null)
  offs.forEach((f) => f())
  unsubAudio()
  unsubQuality()
  unsubArtStyle()
  unsubMotion()
  clearInterval(countdownTimer)
})

const begin = (practice: boolean) => socket.sendOrWarn('ROUND_BEGIN', { practice, timeScale: normalizeTimeScale(timeScale.value), options: gameOptions.value })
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
  <div class="relative flex h-[100dvh] w-full items-center justify-center overflow-hidden bg-black">
    <!-- 16:9 舞台，完整滿版等比縮放 -->
    <div class="relative overflow-hidden bg-[#1b1340]" style="width: min(100vw, calc(100dvh * 16 / 9)); aspect-ratio: 16 / 9" data-testid="stage">
      <div ref="stageEl" class="absolute inset-0 isolate" data-testid="game-layer" />

      <HostSettings v-model="showSettings">
            <!-- 目前遊戲資訊 -->
            <div v-if="round" class="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2 text-xs font-bold text-white/80">
              <span class="truncate">{{ round.index + 1 }}/{{ round.total }}・{{ gameName(round.gameId) }}</span>
              <span v-if="round.practice" class="shrink-0 rounded bg-party-400/20 px-1.5 py-0.5 text-[10px] text-party-300">試玩</span>
            </div>

            <section
              v-if="round?.phase === 'instructions'"
              aria-labelledby="round-settings-heading"
              class="mb-3 space-y-2 rounded-xl bg-black/25 p-2.5 text-xs"
              data-testid="advanced-game-settings"
            >
              <h2 id="round-settings-heading" class="font-bold text-white">進階遊戲設定</h2>
              <div class="flex items-center justify-between gap-2">
                <label for="game-time-scale" class="font-medium">時間倍率</label>
                <span data-testid="selected-time-scale" class="font-bold text-party-300">×{{ timeScale }}</span>
                <button type="button" data-testid="reset-time-scale" class="rounded-lg bg-white/15 px-2 py-1" @click="timeScale = 1">恢復預設</button>
              </div>
              <input
                id="game-time-scale"
                data-testid="game-time-scale"
                type="range"
                min="0.5"
                max="2"
                step="0.05"
                :value="timeScale"
                class="w-full accent-amber-400"
                @input="setTimeScale"
              />
              <p class="text-white/70">
                {{ roundMeta?.duration }} 秒 → <span data-testid="scaled-duration" class="font-bold text-party-300">{{ scaledDuration }} 秒</span>
              </p>
              <label v-for="option in roundMeta?.options" :key="option.key" class="flex items-center justify-between gap-2">
                <template v-if="option.key === 'stageSize'">
                  <span class="whitespace-nowrap">舞台大小：<span data-testid="stage-size-value" class="font-bold text-party-300">{{ ((gameOptions[option.key] ?? optionDefault(option, connectedCount)) / 100).toFixed(1) }} 倍</span></span>
                  <input
                    type="range"
                    :min="option.values[0]"
                    :max="option.values[option.values.length - 1]"
                    :step="option.values[1] - option.values[0]"
                    :value="gameOptions[option.key] ?? optionDefault(option, connectedCount)"
                    :data-testid="`game-option-${option.key}`"
                    class="w-full accent-amber-400"
                    @input="gameOptions[option.key] = Number(($event.target as HTMLInputElement).value)"
                  />
                </template>
                <template v-else>{{ option.label }}</template>
                <select
                  v-if="option.key !== 'stageSize'"
                  :value="gameOptions[option.key] ?? optionDefault(option, connectedCount)"
                  @change="gameOptions[option.key] = Number(($event.target as HTMLSelectElement).value)"
                  :data-testid="`game-option-${option.key}`"
                  class="rounded bg-slate-800 px-2 py-1"
                >
                  <option v-for="value in (option.key === 'musicTrack' ? sortMusicTrackValues(option.values) : option.values)" :key="value" :value="value">{{ option.key === 'musicTrack' ? musicTrackLabel(currentGameId, value) : value }}</option>
                </select>
              </label>
              <p v-if="round.gameId === '047-stroop-color'" class="text-white/70">
                每題實際作答時間 {{ formatSeconds(realSeconds(answerSeconds, timeScale)) }} 秒
              </p>
              <div class="flex items-center gap-1.5 rounded-xl bg-black/30 px-2.5 py-1 text-sm" data-testid="instructions-art-style">
                <span class="text-white/70">此款美術風格</span>
                <button
                  type="button"
                  data-testid="instructions-art-classic"
                  class="rounded-lg px-2.5 py-0.5 font-bold transition"
                  :class="activeArtPref === 'classic' ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/80 hover:bg-white/20'"
                  @click="setRoundArtStyle('classic')"
                >
                  Q 版
                </button>
                <button
                  type="button"
                  data-testid="instructions-art-detailed"
                  class="rounded-lg px-2.5 py-0.5 font-bold transition"
                  :class="activeArtPref === 'detailed' ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-white/80 hover:bg-white/20'"
                  @click="setRoundArtStyle('detailed')"
                >
                  精細版
                </button>
                <span
                  v-if="currentDetailedStatus === 'wip'"
                  class="rounded bg-white/10 px-1.5 py-0.5 text-xs text-white/60"
                >
                  精細版未完成
                </span>
              </div>
            </section>

            <!-- 派對與回合控制 -->
            <div class="mb-2.5 grid grid-cols-2 gap-1.5">
              <button
                v-if="round?.phase === 'playing'"
                data-testid="pause"
                class="rounded-xl bg-white/10 px-2.5 py-2 text-xs font-bold text-white hover:bg-white/20"
                @click="showSettings = false; pause()"
              >
                ⏸ 暫停遊戲
              </button>
              <button
                v-if="inGame"
                data-testid="end-game"
                class="rounded-xl bg-amber-500/85 px-2.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                @click="showSettings = false; confirmEndGame = true"
              >
                ⏭ {{ round?.practice ? '結束試玩' : isLast ? '結束這款' : '下一款' }}
              </button>
              <button
                data-testid="finish-match"
                class="rounded-xl bg-emerald-500/85 px-2.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                @click="showSettings = false; confirmFinishMatch = true"
              >
                🏆 提前頒獎
              </button>
              <button
                data-testid="host-exit"
                class="rounded-xl bg-rose-500/80 px-2.5 py-2 text-xs font-bold text-white hover:bg-rose-500"
                @click="showSettings = false; confirmExit = true"
              >
                🚪 離開房間
              </button>
            </div>

            <div class="my-2 border-t border-white/10" />

            <!-- 遊戲美術風格 -->
            <div class="mb-1.5 flex items-center justify-between px-1 text-xs text-white/60">
              <span>全域美術風格</span>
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
                :class="artStyleSnap.globalStyle === 'classic' ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'"
                @click="setGlobalArtStyle('classic')"
              >
                Q 版（Classic）
              </button>
              <button
                data-testid="art-style-detailed"
                class="rounded-xl px-2.5 py-1.5 text-xs font-bold transition"
                :class="artStyleSnap.globalStyle === 'detailed' ? 'bg-emerald-400 text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'"
                @click="setGlobalArtStyle('detailed')"
              >
                精細版
              </button>
            </div>

            <div class="my-2 border-t border-white/10" />

            <!-- 角色動作品質（獨立於美術風格與渲染畫質） -->
            <div class="mb-1.5 flex items-center justify-between px-1 text-xs text-white/60">
              <span>角色動作（獨立於風格）</span>
              <a href="/credits" target="_blank" rel="noopener" class="text-[10px] underline text-white/50" data-testid="motion-credits">素材與音樂授權</a>
            </div>
            <div class="mb-2 grid grid-cols-3 gap-1">
              <button
                v-for="opt in motionOptions"
                :key="opt"
                :data-testid="`motion-${opt}`"
                class="rounded-lg px-1.5 py-1.5 text-[11px] font-bold leading-tight transition"
                :class="motionSnap === opt ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'"
                :title="MOTION_QUALITY_LABEL[opt]"
                @click="setMotion(opt)"
              >
                {{ opt === 'legacy' ? '舊版' : opt === 'standard' ? '標準' : '強化' }}
              </button>
            </div>

            <div class="my-2 border-t border-white/10" />

            <!-- 渲染畫質 -->
            <div class="mb-1.5 flex items-center justify-between px-1 text-xs text-white/60">
              <span>渲染畫質（獨立於風格）</span>
              <span class="font-mono text-emerald-300">{{ qualitySnap.fps }} FPS</span>
            </div>
            <div class="mb-2 grid grid-cols-3 gap-1">
              <button
                v-for="opt in qualityOptions"
                :key="opt.mode"
                :data-testid="`quality-${opt.mode}`"
                class="rounded-lg px-2 py-1.5 text-xs font-bold transition"
                :class="qualitySnap.mode === opt.mode ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'"
                @click="setQualityMode(opt.mode)"
              >
                {{ opt.label }}
              </button>
            </div>
            <p v-if="qualitySnap.autoReason" class="mb-2 rounded-lg bg-amber-500/15 px-2 py-1 text-[11px] leading-snug text-amber-200">
              {{ qualitySnap.autoReason }}
            </p>

            <div class="my-2 border-t border-white/10" />

            <!-- 音量與系統工具 -->
            <div class="mb-2 flex items-center gap-2 px-1">
              <button data-testid="toggle-mute" class="text-base" :title="muted ? '取消靜音' : '靜音'" @click="toggleMute">
                {{ muted || volume === 0 ? '🔇' : volume < 50 ? '🔉' : '🔊' }}
              </button>
              <input
                data-testid="volume-slider"
                type="range"
                min="0"
                max="100"
                :value="muted ? 0 : volume"
                class="min-w-0 flex-1 accent-amber-400"
                @input="onVolumeInput"
              />
              <span class="w-9 text-right text-xs text-white/75">{{ muted ? '0%' : `${volume}%` }}</span>
            </div>
            <div class="grid grid-cols-2 gap-1.5">
              <button
                class="rounded-xl px-2.5 py-1.5 text-xs font-bold transition"
                :class="showLatency ? 'bg-sky-400 text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'"
                @click="showLatency = !showLatency"
              >
                📶 {{ showLatency ? '隱藏延遲' : '顯示延遲' }}
              </button>
              <button
                class="rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white/85 hover:bg-white/20"
                @click="showSettings = false; fullscreen()"
              >
                ⛶ 切換全螢幕
              </button>
            </div>
      </HostSettings>

      <LatencyPanel v-if="showLatency" class="absolute bottom-3 left-3 z-30" />

      <InstructionsPanel
        v-if="round?.phase === 'instructions'"
        :round="round"
        :game="game"
        :intro="room.settings?.intro ?? true"
        :practice-default="room.settings?.practice ?? true"
        :game-options="gameOptions"
        :answer-seconds="answerSeconds"
        :players="room.roster()"
        :player-count="connectedCount"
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

      <div v-if="round?.phase === 'settled' && room.lastResult" class="round-settlement absolute inset-0 grid gap-[3%] bg-[#1b1340]/95 p-[3%]">
        <RoundResults class="min-h-0" :result="room.lastResult" :unit="game?.scoring.unit" />
        <div class="flex min-h-0 flex-col gap-4">
          <h2 class="text-3xl font-black">🏆 累計排行</h2>
          <StandingsTable compact class="min-h-0 flex-1" />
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

<style src="./round-settlement.css"></style>
