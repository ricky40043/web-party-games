<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { playableGames } from '@/games/registry'
import { GameRuntime } from '@/sdk/runtime'
import { InputSender } from '@/sdk/input'
import { practiceRoster, practiceSender } from '@/sdk/local-practice'
import type { ControllerState, GameResult, ResolvedGame, RosterPlayer } from '@/sdk/types'
import { loadGame } from '@/games/registry'
import ControllerPanel from '@/controllers/ControllerPanel.vue'
import GameCover from '@/components/GameCover.vue'
import CharacterPortrait from '@/components/CharacterPortrait.vue'
import { SELECTABLE_CHARACTERS, randomSelectableCharacter } from '@/players'

const props = withDefaults(defineProps<{ initialGame?: string }>(), { initialGame: undefined })
const router = useRouter()

type TabId = 'host' | 'solo' | 'all'
const HOST_NUMBERS = new Set([311, 314, 315, 316, 317])
const SOLO_NUMBERS = new Set([307, 308, 309, 310, 311, 312, 313])

const tab = ref<TabId>('host')
const query = ref('')
const chosen = ref(
  (props.initialGame && playableGames.find((g) => g.gameId === props.initialGame)?.gameId)
  ?? playableGames.find((g) => HOST_NUMBERS.has(g.number))?.gameId
  ?? playableGames[0]?.gameId
  ?? '',
)
const meta = computed(() => playableGames.find((g) => g.gameId === chosen.value) ?? null)

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return playableGames.filter((g) => {
    if (tab.value === 'host' && !HOST_NUMBERS.has(g.number)) return false
    if (tab.value === 'solo' && !SOLO_NUMBERS.has(g.number)) return false
    if (!q) return true
    return [g.name, g.gameId, String(g.number).padStart(3, '0'), g.mechanic].some((s) => s.toLowerCase().includes(q))
  })
})

const requestedPlayers = ref(1)
const selectedCharacter = ref(SELECTABLE_CHARACTERS[0] ?? 'bunny')
const characterChoices = computed(() => SELECTABLE_CHARACTERS.slice(0, 12))
const selectedOptions = ref<Record<string, number>>({})
watch(
  meta,
  (m) => {
    if (!m) return
    requestedPlayers.value = m.minPlayers === 1 ? 1 : m.minPlayers
    const next: Record<string, number> = {}
    for (const opt of m.options ?? []) next[opt.key] = opt.default
    selectedOptions.value = next
  },
  { immediate: true },
)

const playerCounts = computed(() => {
  if (!meta.value) return [1]
  const set = new Set([meta.value.minPlayers, 1, 2, 4].filter((n) => n >= meta.value!.minPlayers && n <= meta.value!.maxPlayers))
  return [...set].sort((a, b) => a - b)
})

const phase = ref<'select' | 'loading' | 'playing' | 'paused' | 'result' | 'error'>('select')
const stageEl = ref<HTMLElement | null>(null)
const showPad = ref(true)
const game = shallowRef<ResolvedGame | null>(null)
const roster = ref<RosterPlayer[]>([])
const activeId = ref('local-1')
const states = ref<Record<string, ControllerState>>({})
const activeState = computed(() => states.value[activeId.value] ?? {})
const activeSender = shallowRef<InputSender | null>(null)
const result = ref<GameResult | null>(null)
const error = ref('')

const isHostScreenGame = computed(() => Boolean(meta.value && [314, 315, 316, 317].includes(meta.value.number) && roster.value.length === 1))

let runtime: GameRuntime | null = null
const senders = new Map<string, InputSender>()
let gen = 0
let disposed = false

function stopRuntime() {
  gen++
  for (const s of senders.values()) s.stop()
  senders.clear()
  activeSender.value = null
  runtime?.destroy()
  runtime = null
}

async function start(id?: string) {
  if (id) chosen.value = id
  const m = meta.value
  if (!m) return
  stopRuntime()
  const token = gen
  phase.value = 'loading'
  error.value = ''
  result.value = null
  showPad.value = ![314, 315, 316, 317].includes(m.number) || requestedPlayers.value > 1
  try {
    const def = await loadGame(m.gameId)
    if (disposed || token !== gen) return
    game.value = def
    const count = Math.max(m.minPlayers, Math.min(m.maxPlayers, requestedPlayers.value))
    roster.value = practiceRoster(m, count, '玩家1', selectedCharacter.value)
    activeId.value = roster.value[0].id
    states.value = {}
    await nextTick()
    if (disposed || token !== gen || !stageEl.value) return
    const rid = `solo-${Date.now()}-${token}`
    const rt = new GameRuntime({
      game: def,
      roundId: rid,
      practice: true,
      players: roster.value,
      stage: stageEl.value,
      options: { ...selectedOptions.value },
      sendToPlayers: (patch, targets) => {
        if (token !== gen) return
        for (const p of roster.value) {
          if (!targets?.length || targets.includes(p.id)) {
            states.value[p.id] = { ...states.value[p.id], ...patch }
          }
        }
      },
      onResult: (r) => {
        if (token !== gen) return
        result.value = r
        for (const s of senders.values()) s.stop()
        phase.value = 'result'
        rt.pause()
      },
    })
    runtime = rt
    for (const p of roster.value) {
      senders.set(
        p.id,
        practiceSender(def.gameId, rid, p.id, (inp) => rt.input(inp), () => token === gen && phase.value === 'playing' && activeId.value === p.id),
      )
    }
    activeSender.value = senders.get(activeId.value) ?? null
    await rt.init()
    if (disposed || token !== gen) return
    phase.value = 'playing'
    rt.start()
  } catch (err) {
    if (disposed || token !== gen) return
    stopRuntime()
    error.value = err instanceof Error ? err.message : String(err)
    phase.value = 'error'
  }
}

function switchPlayer(id: string) {
  if (id === activeId.value) return
  activeId.value = id
  activeSender.value = senders.get(id) ?? null
}

function togglePause() {
  if (phase.value === 'playing') {
    runtime?.pause()
    phase.value = 'paused'
  } else if (phase.value === 'paused') {
    runtime?.resume()
    phase.value = 'playing'
  }
}

function backToMenu() {
  stopRuntime()
  phase.value = 'select'
  game.value = null
  result.value = null
}

function optionText(key: string, val: number): string {
  if (key === 'inputMode') return val === 0 ? '現場口頭／大螢幕' : '手機打字模式'
  if (key === 'theme') return val === 0 ? '一般主題' : val === 1 ? '聖誕主題' : '混合主題'
  if (key === 'teamMode') return val === 0 ? '個人對決' : '紅藍分隊'
  if (key === 'allowDuplicate') return val === 0 ? '數字不重複' : '可重複'
  if (key === 'comboBonus') return val === 0 ? '關閉連擊' : '開啟連擊'
  return String(val)
}

onBeforeUnmount(() => {
  disposed = true
  stopRuntime()
})
</script>

<template>
  <div
    class="flex flex-col bg-[#120d2a] text-white"
    :class="phase === 'select' ? 'min-h-screen' : 'h-dvh overflow-hidden'"
    data-testid="solo-party-view"
  >
    <!-- 選單畫面 -->
    <template v-if="phase === 'select'">
      <header class="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#120d2a]/95 px-5 py-4 backdrop-blur">
        <div class="flex items-center gap-3">
          <button type="button" data-testid="solo-exit" class="rounded-xl bg-white/10 px-3 py-2 text-sm font-black hover:bg-white/20" @click="router.push('/')">← 首頁</button>
          <div>
            <h1 class="text-xl font-black text-amber-300">🎲 單機／聚會直玩</h1>
            <p class="text-xs text-white/70">免開房、免掃碼，一台螢幕或平板直接開玩</p>
          </div>
        </div>
        <input
          v-model="query"
          type="search"
          data-testid="solo-search"
          placeholder="搜尋遊戲名稱或編號…"
          class="w-full max-w-xs rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm font-bold text-white placeholder-white/45 outline-none focus:border-amber-300"
        />
      </header>

      <main class="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 p-5">
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="solo-tab-host"
            class="rounded-full px-4 py-2 text-sm font-black transition"
            :class="tab === 'host' ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'"
            @click="tab = 'host'"
          >
            🎤 現場大螢幕主持（免掃碼）
          </button>
          <button
            type="button"
            data-testid="solo-tab-solo"
            class="rounded-full px-4 py-2 text-sm font-black transition"
            :class="tab === 'solo' ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'"
            @click="tab = 'solo'"
          >
            🧠 單人／單機益智直玩
          </button>
          <button
            type="button"
            data-testid="solo-tab-all"
            class="rounded-full px-4 py-2 text-sm font-black transition"
            :class="tab === 'all' ? 'bg-pink-400 text-slate-950' : 'bg-white/10 text-white/85 hover:bg-white/20'"
            @click="tab = 'all'"
          >
            🎮 全部可玩（{{ playableGames.length }}）
          </button>
        </div>

        <div class="grid gap-5 lg:grid-cols-[1fr_360px]">
          <section class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              v-for="g in filtered"
              :key="g.gameId"
              type="button"
              :data-testid="'solo-pick-' + g.gameId"
              class="flex flex-col overflow-hidden rounded-2xl border-2 text-left transition"
              :class="chosen === g.gameId ? 'border-amber-300 bg-amber-400/15 shadow-lg shadow-amber-400/15' : 'border-white/10 bg-white/5 hover:border-white/30'"
              @click="chosen = g.gameId"
            >
              <div class="relative aspect-video w-full overflow-hidden bg-slate-900">
                <GameCover :id="g.gameId" />
                <span class="absolute left-2 top-2 rounded-full bg-black/70 px-2.5 py-0.5 text-xs font-black text-amber-200">#{{ g.number }}</span>
                <span v-if="g.minPlayers === 1" class="absolute right-2 top-2 rounded-full bg-emerald-500/90 px-2.5 py-0.5 text-xs font-black text-slate-950">支援單機</span>
              </div>
              <div class="p-3">
                <div class="font-black">{{ g.name }}</div>
                <p class="mt-1 line-clamp-2 text-xs text-white/70">{{ g.mechanic }}</p>
              </div>
            </button>
            <div v-if="!filtered.length" class="col-span-full rounded-2xl bg-white/5 p-10 text-center text-white/60">
              沒有符合搜尋條件的遊戲
            </div>
          </section>

          <aside v-if="meta" class="sticky top-24 flex h-fit flex-col gap-4 rounded-3xl border border-white/15 bg-white/10 p-5">
            <div>
              <div class="text-xs font-black text-amber-200">#{{ meta.number }}・{{ meta.category }}</div>
              <h2 class="mt-1 text-2xl font-black">{{ meta.name }}</h2>
              <p class="mt-2 text-sm text-white/80">{{ meta.mechanic }}</p>
            </div>

            <div class="space-y-2">
              <div class="text-xs font-black text-white/70">遊玩人數</div>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="n in playerCounts"
                  :key="n"
                  type="button"
                  :data-testid="'solo-count-' + n"
                  class="rounded-xl px-3 py-1.5 text-xs font-black"
                  :class="requestedPlayers === n ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white'"
                  @click="requestedPlayers = n"
                >
                  {{ n === 1 ? '1 人／單機大螢幕' : n + ' 人輪流' }}
                </button>
              </div>
            </div>

            <div class="space-y-2 border-t border-white/10 pt-3">
              <div class="flex items-center justify-between">
                <div class="text-xs font-black text-white/70">主角角色</div>
                <button
                  type="button"
                  data-testid="solo-char-random"
                  class="rounded-lg bg-white/10 px-2 py-0.5 text-[11px] font-bold text-amber-200 hover:bg-white/20"
                  @click="selectedCharacter = randomSelectableCharacter()"
                >
                  🎲 隨機
                </button>
              </div>
              <div class="flex items-center gap-2 overflow-x-auto pb-1">
                <button
                  v-for="cid in characterChoices"
                  :key="cid"
                  type="button"
                  :data-testid="'solo-char-' + cid"
                  class="h-11 w-11 shrink-0 overflow-hidden rounded-xl border-2 p-0.5 transition"
                  :class="selectedCharacter === cid ? 'border-amber-300 bg-amber-400/20 shadow-md shadow-amber-400/30' : 'border-white/15 bg-white/5 hover:border-white/35'"
                  @click="selectedCharacter = cid"
                >
                  <CharacterPortrait :character="cid" view="head" />
                </button>
              </div>
            </div>

            <div v-if="meta.options?.length" class="space-y-3 border-t border-white/10 pt-3">
              <div class="text-xs font-black text-white/70">直開規則設定</div>
              <div v-for="opt in meta.options" :key="opt.key" class="space-y-1">
                <div class="text-xs font-bold text-white/85">{{ opt.label }}</div>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="v in opt.values"
                    :key="v"
                    type="button"
                    class="rounded-lg px-2.5 py-1 text-xs font-black"
                    :class="selectedOptions[opt.key] === v ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-white/85'"
                    @click="selectedOptions[opt.key] = v"
                  >
                    {{ optionText(opt.key, v) }}
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              data-testid="solo-start"
              class="mt-1 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 py-4 text-lg font-black text-slate-950 shadow-lg active:scale-[0.98]"
              @click="start()"
            >
              ▶ 立即開始
            </button>
          </aside>
        </div>
      </main>
    </template>

    <!-- 遊玩畫面（免 WebSocket、全螢幕乾淨佈局） -->
    <template v-else>
      <header class="z-30 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0d0920]/95 px-4 py-2">
        <div class="flex items-center gap-2">
          <button type="button" data-testid="solo-back" class="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-black hover:bg-white/20" @click="backToMenu">← 選遊戲</button>
          <span class="text-sm font-black text-amber-200">{{ meta?.name }}</span>
          <span class="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-white/75">
            {{ isHostScreenGame ? '單機大螢幕主持' : roster.length === 1 ? '單機模式' : roster.length + ' 人輪流' }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <template v-if="roster.length > 1">
            <button
              v-for="(p, i) in roster"
              :key="p.id"
              type="button"
              class="rounded-lg px-2.5 py-1 text-xs font-black"
              :class="activeId === p.id ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/80'"
              @click="switchPlayer(p.id)"
            >
              P{{ i + 1 }}
            </button>
          </template>
          <button
            type="button"
            data-testid="solo-toggle-pad"
            class="rounded-lg bg-cyan-500/25 px-3 py-1.5 text-xs font-black text-cyan-200"
            @click="showPad = !showPad"
          >
            {{ showPad ? '收起操控面板' : '展開操控面板' }}
          </button>
          <button type="button" data-testid="solo-pause" class="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-black" @click="togglePause">
            {{ phase === 'paused' ? '繼續' : '暫停' }}
          </button>
          <button type="button" data-testid="solo-restart" class="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-black" @click="start()">重開</button>
        </div>
      </header>

      <div class="flex min-h-0 flex-1 flex-col">
        <div class="relative min-h-[260px] flex-1 overflow-hidden bg-black">
          <div ref="stageEl" data-testid="solo-stage" class="absolute inset-0 h-full w-full"></div>
          <div v-if="phase === 'loading'" class="absolute inset-0 z-20 grid place-items-center bg-black/70 text-xl font-black">正在載入…</div>
          <div v-if="phase === 'paused'" class="absolute inset-0 z-20 grid place-items-center bg-black/65 text-3xl font-black">⏸ 暫停中</div>
          <div v-if="phase === 'error'" class="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center">
            <div class="text-xl font-black text-rose-300">遊戲載入失敗</div>
            <p class="text-sm text-white/75">{{ error }}</p>
            <button type="button" class="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-black text-slate-950" @click="backToMenu">返回選單</button>
          </div>
          <div v-if="phase === 'result' && result" class="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-[#120d2a]/92 p-6 text-center" data-testid="solo-result">
            <div class="text-3xl font-black text-amber-300">🏁 本局結束</div>
            <div class="w-full max-w-md space-y-2">
              <div
                v-for="p in roster"
                :key="p.id"
                class="flex items-center justify-between rounded-2xl bg-white/10 px-4 py-3 text-base font-black"
              >
                <span>{{ p.name }}</span>
                <span class="text-amber-200">{{ result.details?.[p.id] ?? `${result.scores[p.id] ?? 0} 分` }}</span>
              </div>
            </div>
            <div class="flex gap-3">
              <button type="button" class="rounded-2xl bg-amber-400 px-6 py-3 font-black text-slate-950" @click="start()">🔄 再玩一局</button>
              <button type="button" class="rounded-2xl bg-white/15 px-6 py-3 font-black" @click="backToMenu">換一款</button>
            </div>
          </div>
        </div>

        <div
          v-if="showPad && game && phase === 'playing'"
          data-testid="solo-controls"
          class="relative h-[42vh] max-h-[380px] min-h-[220px] shrink-0 overflow-hidden border-t border-white/15 bg-[#19123a]"
        >
          <ControllerPanel :config="game.controller" :state="activeState" :sender="activeSender" :disabled="phase !== 'playing'" />
        </div>
      </div>
    </template>
  </div>
</template>
