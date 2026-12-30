<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRoomStore } from '@/stores/room'
import { colorHex } from '@/players'
import { SynthAudio } from '@/sdk/audio'
import { createAwardTimeline } from '@/sdk/three/award-timeline'
import { championTitle } from '@/sdk/ranks'
import CelebrationCanvas from './CelebrationCanvas.vue'
import CharacterPortrait from './CharacterPortrait.vue'
import GrandAwardStage from './GrandAwardStage.vue'
import HostSettings from './HostSettings.vue'
import StandingsTable from './StandingsTable.vue'

const props = defineProps<{ host?: boolean }>()
const emit = defineEmits<{ rematch: []; lobby: []; close: [] }>()
const room = useRoomStore()

const allEntries = computed(() =>
  (room.match?.standings ?? [])
    .map((s) => ({ ...s, player: room.playerById(s.playerId)! }))
    .filter((s) => Boolean(s.player)),
)

/** 比賽結束前才加入、還沒上過場的人：不在總排名裡 */
const notPlayed = computed(() => !props.host && Boolean(room.me) && !allEntries.value.some((s) => s.playerId === room.playerId))

const champion = computed(() => allEntries.value[0] ?? null)
/** 同分並列第一的人全部算總冠軍；手機較窄，名字放不下就改寫人數 */
const championText = computed(() => championTitle(allEntries.value.filter((s) => s.rank === 1).map((s) => s.player.name), props.host ? 30 : 12))

/** 經典頒獎台順序：亞軍（左）、冠軍（中最高）、季軍（右） */
const podiumDisplay = computed(() => {
  const top3 = allEntries.value.slice(0, 3)
  if (top3.length <= 1) return top3
  if (top3.length === 2) return [top3[1], top3[0]]
  return [top3[1], top3[0], top3[2]]
})

const rankBadge = (rank: number) => (rank === 1 ? '👑' : rank === 2 ? '🥈' : '🥉')
const rankTitle = (rank: number) => (rank === 1 ? '總冠軍' : rank === 2 ? '亞軍' : '季軍')
const pedestalGradient = (rank: number) => {
  if (rank === 1) return 'from-amber-300 via-yellow-400 to-amber-600 text-amber-950 shadow-[0_0_32px_rgba(251,191,36,0.6)]'
  if (rank === 2) return 'from-slate-100 via-slate-300 to-slate-500 text-slate-900 shadow-[0_0_20px_rgba(226,232,240,0.35)]'
  return 'from-orange-300 via-amber-500 to-orange-800 text-amber-950 shadow-[0_0_20px_rgba(217,119,6,0.4)]'
}

let audio: SynthAudio | null = null
const fanfareTimers: ReturnType<typeof setTimeout>[] = []
const awardTimeline = createAwardTimeline()
let detachTimeline: (() => void) | null = null

onMounted(() => {
  detachTimeline = awardTimeline.attachVisibility()
  if (!props.host) return
  try {
    audio = new SynthAudio()
    audio.victory()
    // 等 victory() 結尾旋律結束後再補一記柔和收尾和弦，避免重疊炸耳
    fanfareTimers.push(setTimeout(() => audio?.beep(523.25, 0.42, 'triangle', 0.12), 950))
    fanfareTimers.push(setTimeout(() => audio?.beep(659.25, 0.42, 'triangle', 0.12), 950))
    fanfareTimers.push(setTimeout(() => audio?.beep(783.99, 0.46, 'triangle', 0.13), 950))
    fanfareTimers.push(setTimeout(() => audio?.beep(1046.5, 0.56, 'sine', 0.14), 1030))
  } catch {
    // 無音效環境安全略過
  }
})

onBeforeUnmount(() => {
  detachTimeline?.()
  detachTimeline = null
  while (fanfareTimers.length) clearTimeout(fanfareTimers.pop()!)
  audio?.close()
  audio = null
})

void emit
</script>

<template>
  <main
    :class="host ? 'h-[100dvh]' : 'h-full'"
    class="relative flex flex-col items-center justify-between gap-4 overflow-hidden bg-[radial-gradient(ellipse_at_top,_rgba(251,191,36,0.22),_rgba(30,27,75,0.96)_48%,_#09071a_100%)] p-5"
    data-testid="final"
  >
    <CelebrationCanvas mode="grand" :timeline="awardTimeline" />
    <HostSettings v-if="host" />

    <!-- 標題與總冠軍榮耀宣告 -->
    <header class="relative z-20 flex flex-col items-center gap-1.5 text-center">
      <div class="inline-flex items-center gap-2 rounded-full border border-amber-300/70 bg-amber-400/20 px-5 py-1 text-sm font-black tracking-[0.22em] text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.35)]">
        🎆 GRAND FINALE AWARD CEREMONY 🎆
      </div>
      <h1 class="bg-gradient-to-b from-white via-amber-200 to-amber-400 bg-clip-text whitespace-nowrap text-[clamp(1rem,6vw,2.25rem)] font-black tracking-wide text-transparent drop-shadow-[0_6px_24px_rgba(251,191,36,0.55)] md:text-5xl">
        🏆 終極派對總頒獎典禮 🏆
      </h1>
      <div
        v-if="champion"
        data-testid="champion"
        class="mt-1 inline-flex max-w-full items-center gap-3 rounded-full border-2 border-amber-300/80 bg-gradient-to-r from-amber-500/30 via-yellow-400/25 to-amber-500/30 px-5 py-1.5 shadow-[0_0_24px_rgba(251,191,36,0.45)] backdrop-blur-md"
      >
        <span class="text-2xl">👑</span>
        <span class="min-w-0 truncate text-lg font-black text-amber-100 md:text-xl">{{ championText }}</span>
        <span class="shrink-0 rounded-full bg-amber-300 px-3 py-0.5 text-sm font-black text-amber-950">{{ champion.total }} 分</span>
      </div>
    </header>

    <!-- 主舞台區域：主持人端展示 3D 大頒獎典禮 + 排行榜，手機端展示立體頒獎台 -->
    <section v-if="host" class="relative z-20 grid min-h-0 w-full max-w-7xl flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
      <!-- 3D 盛大頒獎典禮舞台 -->
      <div class="relative min-h-[260px] overflow-hidden rounded-3xl border-2 border-amber-300/40 bg-indigo-950/60 shadow-[0_0_45px_rgba(251,191,36,0.2)] lg:col-span-8">
        <GrandAwardStage :entries="allEntries" :timeline="awardTimeline" />
        <!-- 底部前三名榮耀徽章列 -->
        <div class="pointer-events-none absolute inset-x-4 bottom-3 flex items-end justify-center gap-3">
          <div
            v-for="s in podiumDisplay"
            :key="s.playerId"
            class="flex items-center gap-2.5 rounded-2xl border px-3.5 py-2 backdrop-blur-md"
            :class="s.rank === 1 ? 'border-amber-300 bg-amber-500/30 shadow-[0_0_24px_rgba(251,191,36,0.5)] scale-105' : 'border-white/25 bg-slate-950/65'"
          >
            <div
              class="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white shadow"
              :style="{ background: colorHex(s.player.color) }"
            >
              <CharacterPortrait :character="s.player.character" avatar />
            </div>
            <div class="leading-tight">
              <div class="text-xs font-black text-amber-200">{{ rankBadge(s.rank) }} {{ rankTitle(s.rank) }}</div>
              <div class="max-w-[7rem] truncate text-base font-black text-white">{{ s.player.name }}</div>
              <div class="text-xs font-bold text-party-300">{{ s.total }} 分</div>
            </div>
          </div>
        </div>
      </div>

      <!-- 右側完整總積分榜 -->
      <div class="flex min-h-0 flex-col rounded-3xl border border-white/15 bg-black/35 p-4 backdrop-blur-md lg:col-span-4">
        <div class="mb-2 flex items-center justify-between border-b border-white/10 pb-2">
          <h2 class="text-lg font-black text-amber-200">🎖️ 最終總積分榜</h2>
          <span class="text-xs font-bold text-white/60">{{ allEntries.length }} 位玩家</span>
        </div>
        <StandingsTable :highlight="room.playerId" class="min-h-0 flex-1 overflow-y-auto" />
      </div>
    </section>

    <!-- 手機端精緻頒獎台 -->
    <section v-else class="relative z-20 flex min-h-0 w-full max-w-2xl flex-1 flex-col items-center gap-4">
      <div class="flex items-end justify-center gap-4 pt-2">
        <div
          v-for="(s, idx) in podiumDisplay"
          :key="s.playerId"
          class="flex animate-pop-in flex-col items-center gap-1.5"
          :style="{ animationDelay: `${idx * 140}ms`, animationFillMode: 'both' }"
        >
          <div class="text-2xl">{{ rankBadge(s.rank) }}</div>
          <div
            class="grid place-items-center overflow-hidden rounded-full border-4 shadow-xl"
            :class="s.rank === 1 ? 'h-24 w-24 border-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.65)]' : 'h-20 w-20 border-white'"
            :style="{ background: colorHex(s.player.color) }"
          >
            <CharacterPortrait :character="s.player.character" avatar />
          </div>
          <div class="max-w-[7rem] truncate text-base font-black">{{ s.player.name }}</div>
          <div
            class="flex w-24 flex-col items-center justify-start rounded-t-2xl bg-gradient-to-b pt-2 font-black"
            :class="pedestalGradient(s.rank)"
            :style="{ height: `${[132, 96, 74][s.rank - 1]}px` }"
          >
            <span class="text-3xl leading-none">{{ s.rank }}</span>
            <span class="mt-1 text-xs font-extrabold opacity-80">{{ s.total }} 分</span>
          </div>
        </div>
      </div>
      <StandingsTable :highlight="room.playerId" class="min-h-0 w-full flex-1 overflow-y-auto" />
    </section>

    <!-- 底部操作列 -->
    <footer class="relative z-20 flex flex-wrap items-center justify-center gap-4">
      <template v-if="host">
        <button data-testid="to-lobby" class="btn-primary px-8 py-3.5 text-xl shadow-[0_0_24px_rgba(251,191,36,0.4)]" @click="$emit('lobby')">
          🏠 返回遊戲大廳
        </button>
        <button class="btn-ghost px-6 py-3.5" @click="$emit('close')">關閉房間</button>
      </template>
      <p v-else-if="notPlayed" data-testid="final-waiting" class="rounded-2xl bg-white/15 px-4 py-2 text-center font-bold">你已加入，這場還沒上場。<br />等主持人返回大廳，就能一起玩下一場！</p>
      <p v-else class="text-white/75">等主持人返回遊戲大廳…</p>
    </footer>
  </main>
</template>
