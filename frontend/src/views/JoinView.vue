<script setup lang="ts">
import { isSelectableCharacter, randomSelectableCharacter } from '@/players'
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import RoomCodeInput from '@/components/RoomCodeInput.vue'
import CharacterPicker from '@/components/CharacterPicker.vue'
import { useSocketStore } from '@/stores/socket'
import { on } from '@/utils/bus'
import { isValidRoomCode, sanitizeRoomCode } from '@/utils/roomCode'

const QrScanner = defineAsyncComponent(() => import('@/components/QrScanner.vue'))

const props = defineProps<{ roomId?: string }>()
const socket = useSocketStore()
const code = ref(sanitizeRoomCode(props.roomId ?? ''))
const name = ref('')
const character = ref('')
const nameInput = ref<HTMLInputElement | null>(null)
const needName = ref(false)
const joining = ref(false)
const absorbing = ref(false)
const queuedJoin = ref(false)
function selectionChanged(id: string) {
  character.value = id
  if (queuedJoin.value) {
    queuedJoin.value = false
    absorbing.value = false
    join()
  }
}
function confirmIntent() {
  if (canJoin.value) queuedJoin.value = true
}
function transitionChanged(active: boolean) {
  absorbing.value = active
  if (!active) queuedJoin.value = false
}
const scanning = ref(false)
const errorText = ref('')
const badLink = Boolean(props.roomId) && !isValidRoomCode(code.value)
const canJoin = computed(() => isValidRoomCode(code.value) && socket.isConnected && !joining.value)

const off = on('error', (e: { code: string; message?: string }) => {
  joining.value = false
  if (e.code === 'NAME_REQUIRED') {
    needName.value = true
    errorText.value = ''
    setTimeout(() => nameInput.value?.focus(), 50)
  } else {
    errorText.value = e.message || '加入失敗，請確認房號'
  }
})
onBeforeUnmount(off)
watch(code, () => { errorText.value = ''; queuedJoin.value = false })
watch(() => socket.isConnected, connected => { if (!connected) { joining.value = false; queuedJoin.value = false } })

function join() {
  if (!canJoin.value) return
  if (absorbing.value) { queuedJoin.value = true; return }
  joining.value = true
  errorText.value = ''
  socket.joinRoom(code.value, name.value.trim(), isSelectableCharacter(character.value) ? character.value : randomSelectableCharacter())
}

function onScanned(roomCode: string) {
  scanning.value = false
  code.value = roomCode
  // 掃碼只填入房號，讓新玩家先選角色再加入。
}
</script>

<template>
  <div class="h-full overflow-y-auto">
    <main class="mx-auto flex min-h-full max-w-md flex-col px-3 sm:px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
      <RouterLink to="/" class="self-start rounded-full bg-white/10 px-4 py-2 text-sm font-bold text-white/80 active:scale-95">‹ 首頁</RouterLink>

      <div class="flex flex-1 flex-col gap-3 py-3 sm:gap-6 sm:py-6">
        <header class="text-center">
          <h1 class="bg-gradient-to-r from-party-300 via-pink-300 to-sky2-400 bg-clip-text text-2xl font-black text-transparent sm:text-4xl">🎮 加入派對</h1>
          <p class="mt-1 text-xs text-white/70">輸入房號，開啟 3D 選角並確認即可加入</p>
        </header>

        <section class="flex flex-col gap-3 rounded-[1.5rem] border border-white/15 bg-white/10 p-3 shadow-xl backdrop-blur sm:gap-5 sm:p-6">
          <p v-if="badLink" class="rounded-2xl bg-amber-400/20 px-4 py-2.5 text-center text-sm font-bold text-amber-200">這個連結的房號不正確，請重新輸入 4 碼房號</p>
          <div>
            <label class="mb-2 block text-center text-sm font-bold text-white/70">房號</label>
            <RoomCodeInput v-model="code" testid="join-code" :autofocus="!code" @submit="join" />
          </div>
          <div>
            <label class="mb-2 block text-sm font-bold text-white/70">暱稱</label>
            <input
              ref="nameInput"
              v-model="name"
              data-testid="join-name"
              class="field text-center text-lg"
              :class="needName ? 'border-rose-400 ring-2 ring-rose-400/30' : ''"
              maxlength="16"
              :placeholder="needName ? '這個房間要先輸入暱稱' : '留空會自動取名'"
              @keyup.enter="join"
            />
          </div>
          <CharacterPicker :model-value="character" allow-random test-prefix="join-character" @update:model-value="selectionChanged" @transition="transitionChanged" :can-queue-join="canJoin" :join-queued="queuedJoin" auto-join-on-confirm @confirm-intent="confirmIntent" @queue-join="join" />
          <p class="text-center text-xs text-white/60">可以和其他玩家選相同角色，加入後也能在大廳更換。</p>
          <p v-if="errorText" class="rounded-2xl bg-rose-500/20 px-4 py-2.5 text-center text-sm font-bold text-rose-200" data-testid="join-error">{{ errorText }}</p>
          <button data-testid="join-btn" class="btn-primary py-4 text-xl" :disabled="!canJoin" @click="join">
            {{ joining ? '加入中…' : '加入遊戲' }}
          </button>
          <div class="flex items-center gap-3 text-xs text-white/40">
            <span class="h-px flex-1 bg-white/15" />或<span class="h-px flex-1 bg-white/15" />
          </div>
          <button data-testid="open-scanner" class="btn-ghost py-3.5 text-base" @click="scanning = true">📷 掃描 QR Code</button>
        </section>
      </div>
    </main>

    <QrScanner v-if="scanning" @code="onScanned" @close="scanning = false" />
  </div>
</template>
