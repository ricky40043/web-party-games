<script setup lang="ts">
import { computed } from 'vue'
import { useRoomStore } from '@/stores/room'
import PlayerChip from './PlayerChip.vue'

const props = defineProps<{ compact?: boolean; highlight?: string }>()
const room = useRoomStore()
const rows = computed(() =>
  (room.match?.standings ?? []).map((s) => ({ ...s, player: room.playerById(s.playerId) })).filter((r) => r.player),
)
void props
</script>

<template>
  <ol class="space-y-2" data-testid="standings">
    <li
      v-for="r in rows"
      :key="r.playerId"
      class="flex items-center gap-3 rounded-2xl px-3 py-2"
      :class="r.playerId === highlight ? 'bg-party-400/30 ring-2 ring-party-300' : 'bg-black/20'"
    >
      <span class="w-8 text-center text-2xl font-black" :class="r.rank === 1 ? 'text-party-300' : ''">{{ r.rank }}</span>
      <PlayerChip :player="r.player!" :size="compact ? 'sm' : 'md'" wrap class="min-w-0 flex-1" />
      <span class="text-2xl font-black tabular-nums">{{ r.total }}</span>
    </li>
  </ol>
</template>
