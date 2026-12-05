<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSocketStore } from '@/stores/socket'
import { playableGames } from '@/games/registry'
import RoomCodeInput from '@/components/RoomCodeInput.vue'
import HomeIntro from '@/components/HomeIntro.vue'
import { isValidRoomCode } from '@/utils/roomCode'

// 相機掃描只在按下按鈕時才載入（連 QR 解碼庫一起延後載入）
const QrScanner = defineAsyncComponent(() => import('@/components/QrScanner.vue'))

const socket = useSocketStore()
const router = useRouter()
const hostName = ref('')
const code = ref('')
const scanning = ref(false)
const canJoin = computed(() => isValidRoomCode(code.value))

const create = () => socket.createRoom(hostName.value.trim())
const go = (roomCode: string) => router.push(`/join/${roomCode}`)
const join = () => canJoin.value && go(code.value)
function onScanned(roomCode: string) {
  scanning.value = false
  go(roomCode)
}
</script>

<template>
  <div class="relative isolate h-full overflow-y-auto">
    <HomeIntro />
    <main class="relative z-10 mx-auto flex min-h-full max-w-4xl flex-col items-center justify-center gap-8 px-5 py-10 pt-[max(4.5rem,env(safe-area-inset-top))]">
      <header class="text-center">
        <div class="flex justify-center gap-3 text-6xl md:text-7xl">
          <span class="animate-bob">🎉</span>
          <span class="animate-bob [animation-delay:0.2s]">🎮</span>
          <span class="animate-bob [animation-delay:0.4s]">📱</span>
        </div>
        <h1 class="mt-4 bg-gradient-to-r from-party-300 via-pink-300 to-sky2-400 bg-clip-text text-5xl font-black tracking-tight text-transparent md:text-6xl">派對遊戲機</h1>
        <p class="mt-3 text-base text-white/80 md:text-lg">大螢幕開房、手機掃碼就是控制器。2～8 人，{{ playableGames.length }} 款小遊戲。</p>
      </header>

      <div class="grid w-full gap-5 md:grid-cols-2">
        <!-- 加入：手機使用者最常用，小螢幕時排在最上面 -->
        <section class="order-1 flex flex-col gap-4 rounded-[2rem] border border-sky2-400/40 bg-gradient-to-b from-sky2-400/15 to-white/5 p-6 shadow-xl backdrop-blur md:order-2">
          <div>
            <h2 class="text-2xl font-black">📱 我要加入</h2>
            <p class="mt-1 text-sm text-white/70">輸入大螢幕上的 4 碼房號，或用相機掃 QR Code。</p>
          </div>
          <RoomCodeInput v-model="code" testid="room-code" @submit="join" />
          <button data-testid="join-room" class="btn-blue py-4 text-xl" :disabled="!canJoin" @click="join">加入派對</button>
          <div class="flex items-center gap-3 text-xs text-white/40">
            <span class="h-px flex-1 bg-white/15" />或<span class="h-px flex-1 bg-white/15" />
          </div>
          <button data-testid="open-scanner" class="btn-ghost py-4 text-lg" @click="scanning = true">📷 用相機掃描 QR Code</button>
        </section>

        <section class="order-2 flex flex-col gap-4 rounded-[2rem] border border-party-400/40 bg-gradient-to-b from-party-400/15 to-white/5 p-6 shadow-xl backdrop-blur md:order-1">
          <div>
            <h2 class="text-2xl font-black">📺 我要當主畫面</h2>
            <p class="mt-1 text-sm text-white/70">用電腦或電視開房間，大家看這個畫面玩。主持人不算玩家，想玩的話再用手機加入。</p>
          </div>
          <input v-model="hostName" data-testid="host-name" class="field" maxlength="16" placeholder="主持人名字（選填）" />
          <button data-testid="create-room" class="btn-primary mt-auto py-4 text-xl" :disabled="!socket.isConnected" @click="create">開一間房</button>
        </section>
      </div>
      <button data-testid="open-practice" class="btn-blue w-full py-4 text-xl" @click="router.push('/practice')">🎮 單人試玩（不用開房）</button>
      <p v-if="!socket.isConnected" class="text-sm text-white/60">連線中…</p>
    </main>

    <QrScanner v-if="scanning" @code="onScanned" @close="scanning = false" />
  </div>
</template>
