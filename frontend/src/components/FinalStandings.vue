<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoomStore } from '@/stores/room'
import { characterEmoji, colorHex } from '@/players'
import StandingsTable from './StandingsTable.vue'

defineProps<{ host?: boolean }>()
const emit = defineEmits<{ rematch: []; lobby: []; close: [] }>()
const room = useRoomStore()
const podium = computed(() =>
  (room.match?.standings ?? [])
    .filter((s) => s.rank <= 3)
    .map((s) => ({ ...s, player: room.playerById(s.playerId) }))
    .filter((s) => s.player),
)
onMounted(async () => {
  // 慶祝動畫：用 CSS 粒子，不需要外部套件
})
void emit
</script>

<template>
  <main class="flex h-[100dvh] flex-col items-center gap-6 overflow-hidden p-6" data-testid="final">
    <h1 class="text-5xl font-black">🏆 總排名</h1>
    <div class="flex items-end justify-center gap-6">
      <div v-for="s in podium" :key="s.playerId" class="flex animate-pop-in flex-col items-center gap-2">
        <div class="grid h-24 w-24 place-items-center rounded-full border-4 border-white text-6xl" :style="{ background: colorHex(s.player!.color) }">
          {{ characterEmoji(s.player!.character) }}
        </div>
        <div class="text-xl font-black">{{ s.player!.name }}</div>
        <div
          class="grid w-32 place-items-start justify-center rounded-t-2xl bg-party-400 pt-2 text-4xl font-black text-black"
          :style="{ height: `${[180, 130, 100][s.rank - 1]}px` }"
        >
          {{ s.rank }}
        </div>
      </div>
    </div>
    <StandingsTable :highlight="room.playerId" class="w-full max-w-2xl min-h-0 flex-1 overflow-y-auto" />
    <div v-if="host" class="flex gap-4">
      <button data-testid="rematch" class="btn-primary px-8 py-4 text-xl" @click="$emit('rematch')">🔁 同一批人再玩一局</button>
      <button data-testid="to-lobby" class="btn-blue px-8 py-4 text-xl" @click="$emit('lobby')">回大廳重選遊戲</button>
      <button class="btn-ghost px-6 py-4" @click="$emit('close')">關閉房間</button>
    </div>
    <p v-else class="text-white/70">等主持人決定要不要再玩一局…</p>
  </main>
</template>
