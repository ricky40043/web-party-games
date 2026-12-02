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
  <div v-if="me" class="h-full overflow-y-auto">
    <div class="mx-auto flex min-h-full w-full max-w-lg flex-col justify-center gap-4 p-4 sm:py-6">
      <div class="card flex items-center justify-between gap-3 p-4">
        <PlayerChip :player="me" size="lg" />
        <button class="btn-ghost shrink-0 px-3 py-2 text-sm" @click="(editing = !editing), (newName = me.name)">改名</button>
      </div>
      <div v-if="editing" class="flex gap-2">
        <input v-model="newName" class="field" maxlength="16" data-testid="rename-input" @keyup.enter="rename" />
        <button class="btn-primary shrink-0" @click="rename">確定</button>
      </div>

      <section class="card flex flex-col gap-3 p-4">
        <h3 class="text-sm font-black tracking-wide text-white/80">🎨 顏色</h3>
        <div class="grid grid-cols-8 justify-items-center gap-2">
          <button
            v-for="(c, id) in COLORS"
            :key="id"
            :data-testid="`color-${id}`"
            class="aspect-square w-full max-w-[3rem] rounded-full border-4 transition hover:scale-105 disabled:opacity-25"
            :class="me.color === id ? 'scale-110 border-white shadow-lg' : 'border-transparent'"
            :style="{ background: c.hex }"
            :disabled="takenColors.has(id as string)"
            :title="c.label"
            @click="setColor(id as string)"
          />
        </div>
      </section>

      <section class="card flex flex-col gap-3 p-4">
        <h3 class="text-sm font-black tracking-wide text-white/80">🐾 角色</h3>
        <div class="grid grid-cols-4 gap-2 sm:grid-cols-6">
          <button
            v-for="(c, id) in CHARACTERS"
            :key="id"
            class="flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 transition hover:bg-white/20 active:scale-95"
            :class="me.character === id ? 'bg-party-400 text-[#2a1a00] shadow-md shadow-party-500/30 hover:bg-party-300' : 'bg-white/10 text-white'"
            @click="setCharacter(id as string)"
          >
            <span class="text-3xl leading-none">{{ c.emoji }}</span>
            <span class="text-[11px] font-bold leading-tight opacity-85">{{ c.label }}</span>
          </button>
        </div>
      </section>

      <button
        data-testid="ready"
        class="btn py-4 text-2xl shadow-xl"
        :class="me.ready ? 'bg-emerald-400 text-black' : 'bg-party-400 text-[#2a1a00]'"
        @click="toggleReady"
      >
        {{ me.ready ? '✔ 準備好了（點一下取消）' : '我準備好了！' }}
      </button>
      <p class="text-center text-sm text-white/60">房間裡 {{ room.players.length }} 人・等主持人開始</p>
    </div>
  </div>
</template>
