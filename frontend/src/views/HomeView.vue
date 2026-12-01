<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useSocketStore } from '@/stores/socket'
import { playableGames } from '@/games/registry'

const socket = useSocketStore()
const router = useRouter()
const hostName = ref('')
const code = ref('')

const create = () => socket.createRoom(hostName.value.trim())
const join = () => code.value.trim() && router.push(`/join/${code.value.trim().toUpperCase()}`)
</script>

<template>
  <main class="mx-auto flex min-h-full max-w-4xl flex-col items-center justify-center gap-10 px-6 py-12">
    <header class="text-center">
      <div class="text-7xl">🎉🎮📱</div>
      <h1 class="mt-4 text-5xl font-black tracking-tight md:text-6xl">派對遊戲機</h1>
      <p class="mt-3 text-lg text-white/80">大螢幕開房、手機掃碼就是控制器。2～8 人，目前有 {{ playableGames.length }} 款小遊戲。</p>
    </header>

    <div class="grid w-full gap-6 md:grid-cols-2">
      <section class="card flex flex-col gap-4">
        <h2 class="text-2xl font-black">📺 我要當主畫面</h2>
        <p class="text-sm text-white/70">用電腦或電視開房間，大家看這個畫面玩。主持人不算玩家，想玩的話再用手機加入。</p>
        <input v-model="hostName" data-testid="host-name" class="field" maxlength="16" placeholder="主持人名字（選填）" />
        <button data-testid="create-room" class="btn-primary py-4 text-xl" :disabled="!socket.isConnected" @click="create">開一間房</button>
      </section>
      <section class="card flex flex-col gap-4">
        <h2 class="text-2xl font-black">📱 我要加入</h2>
        <p class="text-sm text-white/70">掃大螢幕上的 QR Code，或輸入六碼房號。</p>
        <input
          v-model="code"
          data-testid="room-code"
          class="field text-center text-2xl font-black uppercase tracking-[0.4em]"
          maxlength="6"
          placeholder="房號"
          @keyup.enter="join"
        />
        <button class="btn-blue py-4 text-xl" :disabled="code.trim().length < 4" @click="join">加入</button>
      </section>
    </div>
    <p v-if="!socket.isConnected" class="text-sm text-white/60">連線中…</p>
  </main>
</template>
