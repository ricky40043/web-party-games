<script setup lang="ts">
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import FinalStandings from '@/components/FinalStandings.vue'
import HostLobby from '@/components/HostLobby.vue'
import HostStage from '@/components/HostStage.vue'
import { useWakeLock } from '@/utils/wakeLock'

defineProps<{ roomId: string }>()
const room = useRoomStore()
const socket = useSocketStore()
useWakeLock()
</script>

<template>
  <div v-if="!room.snapshot" class="grid h-[100dvh] place-items-center text-xl text-white/70">連線中…</div>
  <HostLobby v-else-if="room.status === 'lobby'" />
  <HostStage v-else-if="room.status === 'playing'" />
  <FinalStandings
    v-else
    host
    @rematch="socket.sendOrWarn('REMATCH')"
    @lobby="socket.sendOrWarn('RETURN_TO_LOBBY')"
    @close="socket.leaveRoom()"
  />
</template>
