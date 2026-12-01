<script setup lang="ts">
import { computed } from 'vue'
import FinalStandings from '@/components/FinalStandings.vue'
import PlayerGame from '@/components/PlayerGame.vue'
import PlayerLobby from '@/components/PlayerLobby.vue'
import { characterEmoji, colorHex } from '@/players'
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import { useWakeLock } from '@/utils/wakeLock'

defineProps<{ roomId: string }>()
const room = useRoomStore()
const socket = useSocketStore()
const me = computed(() => room.me)
const total = computed(() => room.match?.standings.find((s) => s.playerId === room.playerId)?.total ?? 0)
useWakeLock()
</script>

<template>
  <div class="pad-surface flex h-[100dvh] flex-col overflow-hidden">
    <header v-if="me" class="flex items-center gap-3 px-4 py-2" :style="{ background: colorHex(me.color) + '55' }">
      <span class="grid h-9 w-9 place-items-center rounded-full border-2 border-white text-xl" :style="{ background: colorHex(me.color) }">{{ characterEmoji(me.character) }}</span>
      <span class="min-w-0 flex-1 truncate font-black" data-testid="my-name">{{ me.name }}</span>
      <span class="text-sm font-bold" data-testid="my-total">{{ total }} 分</span>
      <span class="flex items-center gap-1 text-xs" data-testid="conn">
        <span class="h-2.5 w-2.5 rounded-full" :class="socket.isConnected ? 'bg-emerald-400' : 'bg-rose-500 animate-pulse'" />
        {{ socket.isConnected ? `${socket.rtt}ms` : '重連中' }}
      </span>
    </header>
    <div class="min-h-0 flex-1">
      <div v-if="!room.snapshot || !me" class="grid h-full place-items-center text-white/70">連線中…</div>
      <PlayerLobby v-else-if="room.status === 'lobby'" />
      <PlayerGame v-else-if="room.status === 'playing'" />
      <FinalStandings v-else />
    </div>
  </div>
</template>
