<script setup lang="ts">
import { ref, watch } from 'vue'
import { useSocketStore } from '@/stores/socket'
import { on } from '@/utils/bus'
import { onBeforeUnmount } from 'vue'

const props = defineProps<{ roomId?: string }>()
const socket = useSocketStore()
const code = ref((props.roomId ?? '').toUpperCase())
const name = ref('')
const needName = ref(false)
const joining = ref(false)

const off = on('error', (e: { code: string }) => {
  joining.value = false
  if (e.code === 'NAME_REQUIRED') needName.value = true
})
onBeforeUnmount(off)

function join() {
  if (!code.value.trim()) return
  joining.value = true
  socket.joinRoom(code.value.trim(), name.value.trim())
}

// 掃 QR 進來而且房間不要求取名：連上就直接加入，少按一個按鈕
let auto = Boolean(props.roomId)
watch(
  () => socket.isConnected,
  (ok) => {
    if (ok && auto) {
      auto = false
      join()
    }
  },
  { immediate: true },
)
</script>

<template>
  <main class="mx-auto flex h-[100dvh] max-w-md flex-col justify-center gap-5 overflow-hidden px-6">
    <h1 class="text-center text-3xl font-black">📱 加入派對</h1>
    <input v-model="code" data-testid="join-code" class="field text-center text-3xl font-black uppercase tracking-[0.4em]" maxlength="6" placeholder="房號" />
    <input v-model="name" data-testid="join-name" class="field" maxlength="16" :placeholder="needName ? '這個房間要輸入暱稱' : '暱稱（留空會自動取名）'" @keyup.enter="join" />
    <button data-testid="join-btn" class="btn-primary py-4 text-xl" :disabled="!socket.isConnected || joining" @click="join">
      {{ joining ? '加入中…' : '加入遊戲' }}
    </button>
    <RouterLink to="/" class="text-center text-sm text-white/60">回首頁</RouterLink>
  </main>
</template>
