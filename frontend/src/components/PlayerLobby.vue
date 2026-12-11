<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { COLORS } from '@/players'
import CharacterPicker from './CharacterPicker.vue'
import { useRoomStore } from '@/stores/room'
import { useSocketStore } from '@/stores/socket'
import PlayerChip from './PlayerChip.vue'
import LobbyControls from './LobbyControls.vue'
import { isTouchDevice, phoneSetupRequested } from '@/controllers/phone-preferences'

const room = useRoomStore()
const socket = useSocketStore()
const touchDevice = isTouchDevice()
const me = computed(() => room.me)
const editing = ref(false)
const newName = ref('')
const takenColors = computed(() => new Set(room.players.filter((p) => p.id !== room.playerId).map((p) => p.color)))

const setColor = (color: string) => socket.sendOrWarn('SET_APPEARANCE', { color })
const changing = ref(false)
const changeNotice = ref('')
let changeTimer: ReturnType<typeof setTimeout> | undefined
let requestedVersion = 0
function clearChange(message = '') {
  clearTimeout(changeTimer)
  changing.value = false
  changeNotice.value = message
}
function setCharacter(character: string) {
  if (!me.value || !socket.isConnected || changing.value || character === me.value.character) return
  requestedVersion = room.lobby.poses[room.playerId]?.appearanceVersion ?? 0
  if (!socket.send('SET_APPEARANCE', { character, appearanceVersion: requestedVersion })) {
    clearChange('連線中斷，未送出換角。')
    return
  }
  changing.value = true
  changeNotice.value = '等候伺服器確認換角…'
  changeTimer = setTimeout(() => clearChange('尚未收到換角確認，請核對目前角色再試。'), 5000)
}
watch(() => room.lobby.poses[room.playerId]?.appearanceVersion, version => {
  if (changing.value && version !== undefined && version > requestedVersion) clearChange()
})
watch(() => socket.isConnected, connected => {
  if (!connected && changing.value) clearChange('連線中斷，重連後顯示伺服器確認的角色。')
})
onBeforeUnmount(() => clearTimeout(changeTimer))
const toggleReady = () => socket.sendOrWarn('SET_READY', { ready: !me.value?.ready })
function rename() {
  if (newName.value.trim()) socket.sendOrWarn('RENAME_PLAYER', { name: newName.value.trim() })
  editing.value = false
}
</script>

<template>
  <div v-if="me" class="h-full overflow-y-auto">
    <div class="mx-auto flex min-h-full w-full max-w-lg flex-col justify-start gap-4 p-4 sm:py-6">
      <div class="card flex items-center justify-between gap-3 p-4">
        <PlayerChip :player="me" size="lg" />
        <button class="btn-ghost shrink-0 px-3 py-2 text-sm" @click="(editing = !editing), (newName = me.name)">改名</button>
      </div>
      <div v-if="editing" class="flex gap-2">
        <input v-model="newName" class="field" maxlength="16" data-testid="rename-input" @keyup.enter="rename" />
        <button class="btn-primary shrink-0" @click="rename">確定</button>
      </div>

      <LobbyControls />
      <!-- Ready sits right under the joystick so it is on screen without scrolling -->
      <button
        data-testid="ready"
        class="btn py-3.5 text-xl shadow-xl"
        :class="me.ready ? 'bg-emerald-400 text-black' : 'bg-party-400 text-[#2a1a00]'"
        @click="toggleReady"
      >
        {{ me.ready ? '✔ 準備好了（點一下取消）' : '我準備好了！' }}
      </button>
      <p class="-mt-2 text-center text-xs text-white/60">房間裡 {{ room.players.length }} 人・等主持人開始</p>
      <button v-if="touchDevice" type="button" class="self-center px-2 py-1 text-sm font-bold text-white/80 underline" @click="phoneSetupRequested = true">手機控制器設定</button>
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
        <CharacterPicker :model-value="me.character" test-prefix="lobby-character" lobby-swap :disabled="!socket.isConnected || changing" @update:model-value="setCharacter" />
        <p v-if="changeNotice" role="status" class="text-xs text-white/75">{{ changeNotice }}</p>
      </section>

    </div>
  </div>
</template>
