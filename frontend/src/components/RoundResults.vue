<script setup lang="ts">
import { computed } from 'vue'
import { gameName } from '@/games/registry'
import type { RoundResultView } from '@/stores/room'
import { useRoomStore } from '@/stores/room'
import PlayerChip from './PlayerChip.vue'

const props = defineProps<{ result: RoundResultView; unit?: string; compact?: boolean }>()
const room = useRoomStore()
const rows = computed(() => props.result.entries.map((e) => ({ ...e, player: room.playerById(e.playerId) })).filter((r) => r.player))
const fmt = (e: { raw: number; hasScore: boolean; playerId: string }) =>
  props.result.details?.[e.playerId] ?? (e.hasScore ? `${Math.round(e.raw * 100) / 100}${props.unit ?? ''}` : '—')
const medal = (rank: number) => ['🥇', '🥈', '🥉'][rank - 1] ?? `${rank}`
</script>

<template>
  <div class="flex flex-col" :class="compact ? 'gap-2' : 'gap-3'" data-testid="round-results">
    <h2 class="font-black" :class="compact ? 'text-lg' : 'text-center text-4xl'">
      {{ result.practice ? '試玩結果（不計分）' : `${gameName(result.gameId)} 結果` }}
    </h2>
    <ol :class="compact ? 'space-y-1' : 'space-y-2'">
      <li
        v-for="(r, i) in rows"
        :key="r.playerId"
        class="flex animate-pop-in items-center rounded-2xl bg-black/25"
        :class="compact ? 'gap-2 px-2 py-1' : 'gap-4 px-4 py-2'"
        :style="{ animationDelay: `${i * 80}ms`, animationFillMode: 'both' }"
      >
        <span class="text-center font-black" :class="compact ? 'w-8 text-xl' : 'w-12 text-3xl'">{{ medal(r.rank) }}</span>
        <PlayerChip :player="r.player!" class="min-w-0 flex-1" />
        <span class="shrink-0 text-white/80" :class="compact ? 'text-base' : 'text-xl'">{{ fmt(r) }}</span>
        <span v-if="!result.practice" class="w-24 text-right text-3xl font-black text-party-300">+{{ r.points }}</span>
      </li>
    </ol>
  </div>
</template>
