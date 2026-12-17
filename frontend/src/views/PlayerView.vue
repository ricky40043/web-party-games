<script setup lang="ts">
import { computed, ref } from 'vue'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import FinalStandings from '@/components/FinalStandings.vue'
import PlayerGame from '@/components/PlayerGame.vue'
import PlayerLobby from '@/components/PlayerLobby.vue'
import { colorHex } from '@/players'
import CharacterPortrait from '@/components/CharacterPortrait.vue'
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import { useWakeLock } from '@/utils/wakeLock'

defineProps<{ roomId: string }>()
const room = useRoomStore()
const socket = useSocketStore()
const me = computed(() => room.me)
const total = computed(() => room.match?.standings.find((s) => s.playerId === room.playerId)?.total ?? 0)
const confirmLeave = ref(false)
const voyage = computed(() => room.status === 'playing' && room.round?.gameId === '297-star-voyage'
  && (room.round.phase === 'instructions' || (['countdown','playing','paused'].includes(room.round.phase) && room.round.roster?.includes(room.playerId))))
const leave = () => {
  confirmLeave.value = false
  socket.leaveRoom()
}
useWakeLock()
</script>

<template>
  <div :class="{ 'voyage-screen': voyage }" class="pad-surface flex h-[100dvh] flex-col overflow-hidden">
    <header v-if="me && !voyage" class="px-4 py-2" :style="{ background: colorHex(me.color) + '55' }">
      <div class="mx-auto flex w-full max-w-2xl items-center gap-2.5">
        <span class="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white text-xl" :style="{ background: colorHex(me.color) }"><CharacterPortrait :character="me.character" /></span>
        <span class="min-w-0 flex-1 truncate font-black" data-testid="my-name">{{ me.name }}</span>
        <span class="shrink-0 text-sm font-bold" data-testid="my-total">{{ total }} 分</span>
        <span class="flex shrink-0 items-center gap-1 text-xs" data-testid="conn">
          <span class="h-2.5 w-2.5 rounded-full" :class="socket.isConnected ? 'bg-emerald-400' : 'bg-rose-500 animate-pulse'" />
          {{ socket.isConnected ? `${socket.rtt}ms` : '重連中' }}
        </span>
        <button
          data-testid="leave-room"
          class="shrink-0 rounded-full bg-black/35 px-3 py-1.5 text-xs font-bold text-white/90 active:scale-90"
          aria-label="退出派對"
          @click="confirmLeave = true"
        >
          🚪 退出
        </button>
      </div>
    </header>
    <div class="min-h-0 flex-1">
      <div v-if="!room.snapshot || !me" class="grid h-full place-items-center text-white/70">連線中…</div>
      <PlayerLobby v-else-if="room.status === 'lobby'" />
      <PlayerGame v-else-if="room.status === 'playing'" />
      <FinalStandings v-else />
    </div>

    <button v-if="voyage" data-testid="leave-room" aria-label="退出派對" class="absolute left-1/2 top-0 z-10 -translate-x-1/2 px-5 py-2 text-xs text-white/75" @click="confirmLeave = true">
      {{ socket.isConnected ? '•••' : '重連中' }}
    </button>
    <ConfirmDialog
      :open="confirmLeave"
      icon="🚪"
      title="要離開這場派對嗎？"
      message="離開後你目前的分數會被清除，之後可以再用房號重新加入。"
      confirm-text="離開派對"
      cancel-text="留下來繼續玩"
      danger
      @confirm="leave"
      @cancel="confirmLeave = false"
    />
  </div>
</template>
