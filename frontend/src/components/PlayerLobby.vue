<script setup lang="ts">
import { computed, ref } from 'vue'
import { CHARACTERS, COLORS } from '@/players'
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import PlayerChip from './PlayerChip.vue'

const room = useRoomStore()
const socket = useSocketStore()
const me = computed(() => room.me)
const editing = ref(false)
const newName = ref('')
const takenColors = computed(() => new Set(room.players.filter((p) => p.id !== room.playerId).map((p) => p.color)))

const setColor = (color: string) => socket.sendOrWarn('SET_APPEARANCE', { color })
const setCharacter = (character: string) => socket.sendOrWarn('SET_APPEARANCE', { character })
const toggleReady = () => socket.sendOrWarn('SET_READY', { ready: !me.value?.ready })
function rename() {
  if (newName.value.trim()) socket.sendOrWarn('RENAME_PLAYER', { name: newName.value.trim() })
  editing.value = false
}
</script>

<template>
  <div v-if="me" class="flex h-full flex-col gap-3 overflow-y-auto p-4">
    <div class="card flex items-center justify-between gap-3 p-4">
      <PlayerChip :player="me" size="lg" />
      <button class="btn-ghost shrink-0 px-3 py-2 text-sm" @click="(editing = !editing), (newName = me.name)">改名</button>
    </div>
    <div v-if="editing" class="flex gap-2">
      <input v-model="newName" class="field" maxlength="16" data-testid="rename-input" @keyup.enter="rename" />
      <button class="btn-primary shrink-0" @click="rename">確定</button>
    </div>

    <section>
      <h3 class="mb-2 font-black">顏色</h3>
      <div class="grid grid-cols-8 gap-2">
        <button
          v-for="(c, id) in COLORS"
          :key="id"
          :data-testid="`color-${id}`"
          class="aspect-square rounded-full border-4 disabled:opacity-25"
          :class="me.color === id ? 'border-white scale-110' : 'border-transparent'"
          :style="{ background: c.hex }"
          :disabled="takenColors.has(id as string)"
          @click="setColor(id as string)"
        />
      </div>
    </section>
    <section>
      <h3 class="mb-2 font-black">角色</h3>
      <div class="grid grid-cols-6 gap-2">
        <button
          v-for="(c, id) in CHARACTERS"
          :key="id"
          class="aspect-square rounded-2xl text-3xl"
          :class="me.character === id ? 'bg-party-400' : 'bg-white/10'"
          @click="setCharacter(id as string)"
        >
          {{ c.emoji }}
        </button>
      </div>
    </section>

    <button
      data-testid="ready"
      class="btn mt-auto py-5 text-2xl"
      :class="me.ready ? 'bg-emerald-400 text-black' : 'bg-party-400 text-black'"
      @click="toggleReady"
    >
      {{ me.ready ? '✔ 準備好了（點一下取消）' : '我準備好了！' }}
    </button>
    <p class="text-center text-sm text-white/60">房間裡 {{ room.players.length }} 人・等主持人開始</p>
  </div>
</template>
