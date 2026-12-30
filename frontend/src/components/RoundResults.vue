<script setup lang="ts">
import { computed } from 'vue'
import { gameName } from '@/games/registry'
import type { RoundResultView } from '@/stores/room'
import { useRoomStore } from '@/stores/room'
import CelebrationCanvas from './CelebrationCanvas.vue'
import PlayerChip from './PlayerChip.vue'

const props = defineProps<{ result: RoundResultView; unit?: string; compact?: boolean }>()
const room = useRoomStore()
const rows = computed(() => props.result.entries.map((e) => ({ ...e, player: room.playerById(e.playerId) })).filter((r) => r.player))
const fmt = (e: { raw: number; hasScore: boolean; playerId: string }) =>
  props.result.details?.[e.playerId] ?? (e.hasScore ? `${Math.round(e.raw * 100) / 100}${props.unit ?? ''}` : '—')
const medal = (rank: number) => ['🥇', '🥈', '🥉'][rank - 1] ?? `${rank}`

const rowStyle = (rank: number) => {
  if (rank === 1) return 'border-2 border-amber-300/90 bg-gradient-to-r from-amber-500/35 via-yellow-400/20 to-amber-500/30 shadow-[0_0_28px_rgba(251,191,36,0.4)]'
  if (rank === 2) return 'border border-slate-200/60 bg-gradient-to-r from-slate-300/25 via-white/10 to-slate-300/20 shadow-[0_0_16px_rgba(226,232,240,0.2)]'
  if (rank === 3) return 'border border-amber-600/70 bg-gradient-to-r from-amber-700/30 via-orange-500/15 to-amber-700/25'
  return 'border border-white/10 bg-black/30'
}
</script>

<template>
  <div class="relative flex flex-col" :class="compact ? 'gap-2' : 'gap-4'" data-testid="round-results">
    <CelebrationCanvas v-if="!compact && !result.practice" mode="round" />

    <div class="relative z-20 flex flex-col items-center gap-1">
      <div
        v-if="!compact && !result.practice"
        class="inline-flex items-center gap-2 rounded-full border border-amber-300/60 bg-amber-400/20 px-4 py-1 text-sm font-black tracking-widest text-amber-200 shadow-lg"
      >
        ✨ 本局頒獎時刻 ✨
      </div>
      <h2
        class="font-black tracking-wide"
        :class="compact ? 'text-lg' : 'bg-gradient-to-b from-white via-amber-100 to-amber-300 bg-clip-text text-center text-4xl text-transparent drop-shadow-[0_4px_16px_rgba(251,191,36,0.45)]'"
      >
        {{ result.practice ? '試玩結果（不計分）' : `${gameName(result.gameId)} 結果` }}
      </h2>
    </div>

    <ol class="relative z-20" :class="compact ? 'space-y-1.5' : 'round-standings overflow-y-auto'">
      <li
        v-for="(r, i) in rows"
        :key="r.playerId"
        class="relative flex animate-pop-in items-center overflow-hidden rounded-2xl backdrop-blur-sm transition-transform"
        :class="[compact ? 'gap-2 px-2.5 py-1.5' : 'gap-4 px-5 py-3', rowStyle(r.rank)]"
        :style="{ animationDelay: `${i * 95}ms`, animationFillMode: 'both' }"
      >
        <div
          v-if="r.rank === 1 && !compact"
          class="pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-pulse"
        />
        <span class="relative text-center font-black" :class="compact ? 'w-8 text-xl' : r.rank === 1 ? 'w-14 text-4xl drop-shadow-[0_0_12px_rgba(251,191,36,0.85)]' : 'w-14 text-3xl'">
          {{ medal(r.rank) }}
        </span>
        <PlayerChip :player="r.player!" class="relative flex-1" :class="compact ? 'min-w-[6rem]' : 'min-w-[9rem]'" :size="compact ? 'sm' : 'md'" />
        <!-- 遊戲的成績說明可能很長（例如「25 分（切 45 顆、炸 8 次，最高 3 連）」）；讓它換行而不是把名字和頭像擠掉 -->
        <span class="relative min-w-0 max-w-[55%] text-right font-bold leading-snug text-white/90" :class="compact ? 'text-base' : 'text-xl'">{{ fmt(r) }}</span>
        <span
          v-if="!result.practice"
          class="relative w-28 text-right font-black"
          :class="[compact ? 'text-xl' : 'text-3xl', r.rank === 1 ? 'text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.7)]' : 'text-party-300']"
        >
          +{{ r.points }}
        </span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.round-standings > li + li {
  margin-top: 0.75rem;
}

/* 八人局保留右側操作區，長說明可在本局榜內捲動。 */
@media (max-height: 900px), (max-width: 1600px) {
  .round-standings > li {
    padding: 2px 12px;
    gap: 8px;
  }
  .round-standings > li + li {
    margin-top: 3px;
  }
}
</style>
